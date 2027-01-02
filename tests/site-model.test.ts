import { describe, expect, it } from 'vitest';
import { analyzeSite, validateSite } from '../src/lib/site-model';
import { createLinkResolver } from '../src/lib/link-resolver';
import { createPathPolicy } from '../src/lib/path-policy';
import type { RawContent } from '../src/lib/site-files';
import { makeSiteInput, REQUIRED_TEMPLATES } from './helpers/site-input';

function clubAboutContent(
  data: Record<string, unknown> = {},
  options: {
    filePath?: string;
    analysisFilePath?: string;
    body?: string;
    example?: boolean;
    contentEntry?: unknown;
  } = {},
): RawContent {
  const {
    filePath = 'src/clubs/robotics/content/pages/about.mdx',
    analysisFilePath,
    body = '',
    example,
    contentEntry,
  } = options;
  return {
    kind: 'club-page',
    filePath,
    data: {
      kind: 'club-page',
      page: 'about',
      club: 'robotics',
      title: '机器人社介绍',
      ...data,
    },
    body,
    ...(analysisFilePath !== undefined ? { analysisFilePath } : {}),
    ...(example ? { example: true } : {}),
    ...(contentEntry !== undefined ? { contentEntry } : {}),
  };
}

describe('site model preflight', () => {
  it('passes a minimal valid site', () => {
    const { diagnostics, model } = analyzeSite(makeSiteInput());
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.entries).toHaveLength(1);
    expect(model.entries[0].id).toBe('open-day');
    expect(model.routes.some((route) => route.kind === 'entry')).toBe(true);
  });

  it('includes a not-found route and keeps the fixed site page routes', () => {
    const { model } = analyzeSite(makeSiteInput());
    const notFound = model.routes.filter((route) => route.kind === 'not-found');
    expect(notFound).toEqual([{ kind: 'not-found', template: 'not_found', pathSegments: ['404'] }]);
    expect(model.routes.filter((route) => route.kind === 'site')).toHaveLength(3);
    expect(model.routes).toContainEqual({
      kind: 'site',
      page: 'clubs',
      template: 'clubs',
      pathSegments: ['clubs'],
    });
  });

  it('requires a not_found site template', () => {
    const input = makeSiteInput();
    input.templateFiles = {
      site: REQUIRED_TEMPLATES.filter((name) => name !== 'not_found'),
      clubs: {},
    };
    const error = analyzeSite(input).diagnostics.find(
      (item) =>
        item.code === 'TEMPLATE_MISSING' && item.file === 'src/site/templates/not_found.astro',
    );
    expect(error).toBeTruthy();
  });

  it('reports a missing private image on the field', () => {
    const input = makeSiteInput();
    (input.contents[0].data as Record<string, unknown>).cover = {
      src: 'cover.png',
      alt: '封面',
    };
    const { diagnostics } = analyzeSite(input);
    const error = diagnostics.find((item) => item.code === 'ASSET_NOT_FOUND');
    expect(error?.file).toBe('src/clubs/robotics/content/entries/activities/open-day.mdx');
    expect(error?.field).toBe('cover');
    expect(error?.ref).toBe('cover.png');
  });

  it('runs the same MDX checks during preflight', () => {
    const input = makeSiteInput();
    input.contents[0].body = "import { X } from './x';\n\n<Nope />";
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'MDX_ESM')).toBe(true);
    expect(diagnostics.some((item) => item.code === 'MDX_COMPONENT_UNKNOWN')).toBe(true);
  });

  it('reports type meta drift', () => {
    const input = makeSiteInput();
    input.typesMetaRaw = {
      activity: { label: '活动', pluralLabel: '活动' },
    };
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'TYPE_META_MISSING')).toBe(true);
  });

  it('rejects an entry trying to become a site page via frontmatter kind/page', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[0].data, { kind: 'site-page', page: 'index' });
    const { diagnostics, model } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'ENTRY_FORBIDDEN_FIELD')).toBe(true);
    expect(model.pages).toHaveLength(3);
  });

  it('rejects a site page whose frontmatter page disagrees with its path', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[1].data, { page: 'about' });
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'SITE_PAGE_PAGE')).toBe(true);
  });

  it('requires exactly one of each site page', () => {
    const missing = makeSiteInput({
      contents: makeSiteInput().contents.filter((item) => item.kind === 'entry'),
    });
    expect(analyzeSite(missing).diagnostics.some((item) => item.code === 'SITE_PAGE_MISSING')).toBe(
      true,
    );

    const base = makeSiteInput();
    const duplicate = makeSiteInput({
      contents: [...base.contents, { ...base.contents[1] }],
    });
    expect(
      analyzeSite(duplicate).diagnostics.some((item) => item.code === 'SITE_PAGE_DUPLICATE'),
    ).toBe(true);

    const missingClubs = makeSiteInput({
      contents: makeSiteInput().contents.filter(
        (item) => !(item.kind === 'site-page' && item.data.page === 'clubs'),
      ),
    });
    expect(
      analyzeSite(missingClubs).diagnostics.some(
        (item) =>
          item.code === 'SITE_PAGE_MISSING' && item.file === 'src/site/content/pages/clubs.mdx',
      ),
    ).toBe(true);
  });

  it('keeps case-distinct file ids distinct even when slugs are overridden', () => {
    const input = makeSiteInput();
    const first = input.contents[0];
    first.filePath = 'src/clubs/robotics/content/entries/activities/foo.mdx';
    (first.data as Record<string, unknown>).slug = 'beta';
    input.contents.push({
      ...first,
      filePath: 'src/clubs/robotics/content/entries/activities/Foo.mdx',
      data: { ...first.data, title: '大写文件条目', slug: 'alpha' },
    });
    const { diagnostics, model } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'ENTRY_ID_COLLISION')).toBe(false);
    expect(diagnostics.some((item) => item.code === 'SLUG_COLLISION')).toBe(false);
    expect(model.entries.map((entry) => entry.id).sort()).toEqual(['Foo', 'foo']);
  });

  it('warns when a shared content asset has only one content owner', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/bg.png',
        filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
        scope: 'club',
        club: 'robotics',
        logical: 'bg.png',
        bytes: 100,
      },
    ];
    (input.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:bg.png', alt: '背景' },
    ];
    const { diagnostics } = analyzeSite(input);
    expect(
      diagnostics.some((item) => item.code === 'SHARED_SINGLE_REF' && item.severity === 'warning'),
    ).toBe(true);
  });

  it('warns about an orphan private asset directory', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'entry:robotics/deleted/cover.png',
        filePath: 'src/clubs/robotics/content/assets/entries/deleted/cover.png',
        scope: 'entry',
        club: 'robotics',
        entryId: 'deleted',
        logical: 'cover.png',
        bytes: 100,
      },
    ];
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'ORPHAN_PRIVATE_ASSET')).toBe(true);
  });

  it('exports validateSite(model) for validating an already-built model', () => {
    const input = makeSiteInput();
    (input.contents[0].data as Record<string, unknown>).cover = {
      src: 'missing.png',
      alt: '缺失封面',
    };
    const { model } = analyzeSite(input);
    const diagnostics = validateSite(model);
    expect(diagnostics.some((item) => item.code === 'ASSET_NOT_FOUND')).toBe(true);
  });

  it('defaults timezone and externalImageHosts when omitted from site meta', () => {
    const input = makeSiteInput();
    delete (input.siteMetaRaw as Record<string, unknown>).timezone;
    delete (input.siteMetaRaw as Record<string, unknown>).externalImageHosts;
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.site.timezone).toBe('Asia/Shanghai');
    expect(model.site.externalImageHosts).toEqual([]);
  });

  it('rejects theme colors whose hex length is not 3/4/6/8', () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).theme = { primary: '#12345' };
    expect(analyzeSite(input).diagnostics.some((item) => item.code === 'SCHEMA')).toBe(true);
  });

  it('supports workshop as a non-timed body type with authors and without activity branches', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/firmware.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '固件文创徽章',
        authors: ['爱丽丝'],
      },
      body: '## 设计说明\n\n正文',
    });
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    const route = model.routes.find((item) => item.kind === 'entry' && item.type === 'workshop');
    expect(route).toBeTruthy();
    if (route?.kind !== 'entry') throw new Error('wrong route');
    expect(route.id).toBe('firmware');
    expect(route.pathSegments).toEqual(['robotics', 'workshop', 'firmware']);
    const entry = model.entries.find((item) => item.type === 'workshop' && item.id === 'firmware');
    expect(entry?.data).toMatchObject({ authors: ['爱丽丝'] });
    // Workshop is not timed, so time/duration diagnostics never apply to it.
    expect(
      diagnostics.some((item) =>
        ['TIME_FORMAT', 'TIME_RANGE', 'DURATION_FORMAT', 'DURATION_MISMATCH'].includes(item.code),
      ),
    ).toBe(false);
  });

  it('rejects event fields on a workshop entry during preflight', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/firmware.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '固件文创徽章',
        startAt: '2027-03-08T14:00:00+08:00',
      },
      body: '',
    });
    const error = analyzeSite(input).diagnostics.find(
      (item) =>
        item.code === 'SCHEMA' &&
        item.file === 'src/clubs/robotics/content/entries/workshops/firmware.mdx',
    );
    expect(error).toBeTruthy();
    expect(error?.field).toBe('startAt');
  });

  it('checks duration against endAt and reports unparseable durations', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[0].data, {
      endAt: '2027-03-01T16:00:00+08:00',
      duration: '1 小时',
    });
    expect(analyzeSite(input).diagnostics.some((item) => item.code === 'DURATION_MISMATCH')).toBe(
      true,
    );

    (input.contents[0].data as Record<string, unknown>).duration = '两个钟头';
    expect(analyzeSite(input).diagnostics.some((item) => item.code === 'DURATION_FORMAT')).toBe(
      true,
    );

    (input.contents[0].data as Record<string, unknown>).duration = '2 小时';
    expect(analyzeSite(input).diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
  });

  it('validates map links, external videos and local attachments', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[0].data, {
      mapLink: 'javascript:alert(1)',
      videos: [{ src: 'http://example.com/recap.mp4' }],
      attachments: [{ src: 'missing.txt', label: '日程' }],
    });
    const codes = new Set(analyzeSite(input).diagnostics.map((item) => item.code));
    expect(codes.has('MAP_LINK')).toBe(true);
    expect(codes.has('VIDEO_URL')).toBe(true);
    expect(codes.has('ASSET_NOT_FOUND')).toBe(true);
  });

  it('accepts a minimal https video and validates gallery videos too', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[0].data, {
      videos: [{ src: 'https://example.com/recap.mp4' }],
    });
    expect(analyzeSite(input).diagnostics.filter((item) => item.severity === 'error')).toEqual([]);

    const gallery = makeSiteInput();
    gallery.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/galleries/robot-gallery.yaml',
      data: {
        club: 'robotics',
        type: 'gallery',
        title: '图集',
        images: [{ src: 'https://example.com/a.png', alt: 'A' }],
        videos: [{ src: 'http://example.com/v.mp4' }],
      },
    });
    expect(analyzeSite(gallery).diagnostics.some((item) => item.code === 'VIDEO_URL')).toBe(true);
  });

  it('validates structural image format, size and duplicate names', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/logo.txt',
        filePath: 'src/clubs/robotics/content/assets/shared/logo.txt',
        scope: 'club',
        club: 'robotics',
        logical: 'logo.txt',
        bytes: 10,
      },
      {
        key: 'club:robotics/banner.svg',
        filePath: 'src/clubs/robotics/content/assets/shared/banner.svg',
        scope: 'club',
        club: 'robotics',
        logical: 'banner.svg',
        bytes: 3 * 1024 * 1024,
      },
      {
        key: 'club:robotics/default-cover.png',
        filePath: 'src/clubs/robotics/content/assets/shared/default-cover.png',
        scope: 'club',
        club: 'robotics',
        logical: 'default-cover.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/default-cover.jpg',
        filePath: 'src/clubs/robotics/content/assets/shared/default-cover.jpg',
        scope: 'club',
        club: 'robotics',
        logical: 'default-cover.jpg',
        bytes: 100,
      },
    ];
    const codes = new Set(analyzeSite(input).diagnostics.map((item) => item.code));
    expect(codes.has('STRUCTURAL_IMAGE_FORMAT')).toBe(true);
    expect(codes.has('STRUCTURAL_IMAGE_SIZE')).toBe(true);
    expect(codes.has('STRUCTURAL_AMBIGUOUS')).toBe(true);
  });

  it('auto-binds members/{id}.* structural avatars when meta omits avatar', () => {
    const input = makeSiteInput();
    (input.clubMetaRaw.robotics as Record<string, unknown>).members = [
      { id: 'alice', name: '爱丽丝' },
      { id: 'bob', name: '鲍勃' },
    ];
    input.assetFiles = [
      {
        key: 'club:robotics/members/alice.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/alice.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/alice.png',
        bytes: 100,
      },
    ];
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    const alice = model.clubs[0].meta.members.find((member) => member.id === 'alice');
    expect(alice?.avatar).toEqual({
      src: 'club:members/alice.png',
      alt: '爱丽丝 avatar',
    });
    const bob = model.clubs[0].meta.members.find((member) => member.id === 'bob');
    expect(bob?.avatar).toBeUndefined();
  });

  it('rejects club overrides of site-only templates', () => {
    const input = makeSiteInput();
    input.templateFiles = {
      site: [...REQUIRED_TEMPLATES],
      clubs: { robotics: ['index'] },
    };
    expect(
      analyzeSite(input).diagnostics.some((item) => item.code === 'TEMPLATE_NOT_OVERRIDABLE'),
    ).toBe(true);

    const notFound = makeSiteInput();
    notFound.templateFiles = {
      site: [...REQUIRED_TEMPLATES],
      clubs: { robotics: ['not_found'] },
    };
    expect(
      analyzeSite(notFound).diagnostics.some(
        (item) =>
          item.code === 'TEMPLATE_NOT_OVERRIDABLE' &&
          item.file === 'src/clubs/robotics/templates/not_found.astro',
      ),
    ).toBe(true);

    const clubs = makeSiteInput();
    clubs.templateFiles = {
      site: [...REQUIRED_TEMPLATES],
      clubs: { robotics: ['clubs'] },
    };
    expect(
      analyzeSite(clubs).diagnostics.some(
        (item) =>
          item.code === 'TEMPLATE_NOT_OVERRIDABLE' &&
          item.file === 'src/clubs/robotics/templates/clubs.astro',
      ),
    ).toBe(true);
  });

  it('validates examples with the same model but never routes them', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/_examples/entries/activities/demo.mdx',
      analysisFilePath: 'src/clubs/robotics/content/entries/activities/demo.mdx',
      example: true,
      data: {
        club: 'robotics',
        type: 'activity',
        title: '示例活动',
        startAt: '2027-04-01T10:00:00+08:00',
      },
      body: '示例正文',
    });
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.entries.some((entry) => entry.example && entry.id === 'demo')).toBe(true);
    expect(model.routes.some((route) => route.kind === 'entry' && route.id === 'demo')).toBe(false);
  });

  it('does not let examples satisfy shared-asset reference counting', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/bg.png',
        filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
        scope: 'club',
        club: 'robotics',
        logical: 'bg.png',
        bytes: 100,
      },
    ];
    (input.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:bg.png', alt: '背景' },
    ];
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/_examples/entries/activities/demo.mdx',
      analysisFilePath: 'src/clubs/robotics/content/entries/activities/demo.mdx',
      example: true,
      data: {
        club: 'robotics',
        type: 'activity',
        title: '示例活动',
        startAt: '2027-04-01T10:00:00+08:00',
        images: [{ src: 'club:bg.png', alt: '背景' }],
      },
      body: '',
    });
    expect(
      analyzeSite(input).diagnostics.some(
        (item) => item.code === 'SHARED_SINGLE_REF' && item.severity === 'warning',
      ),
    ).toBe(true);
  });

  it('rejects the same entry id across different types within one club', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/open-day.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '同 id 文创',
        authors: ['爱丽丝'],
      },
      body: '',
    });
    const { diagnostics } = analyzeSite(input);
    const collision = diagnostics.find((item) => item.code === 'ENTRY_ID_COLLISION');
    expect(collision).toBeTruthy();
    expect(collision?.file).toBe('src/clubs/robotics/content/entries/workshops/open-day.mdx');
    expect(collision?.message).toContain('跨 type');
    // Slugs stay scoped per (club, type): URLs include the type segment.
    expect(diagnostics.some((item) => item.code === 'SLUG_COLLISION')).toBe(false);
  });

  it('allows the same entry id in different clubs', () => {
    const input = makeSiteInput();
    input.clubMetaRaw.photography = {
      name: '摄影社',
      intro: '简介',
      nav: [],
      members: [],
      links: [],
    };
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/photography/content/entries/activities/open-day.mdx',
      data: {
        club: 'photography',
        type: 'activity',
        title: '摄影开放日',
        startAt: '2027-03-03T10:00:00+08:00',
      },
      body: '',
    });
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'ENTRY_ID_COLLISION')).toBe(false);
  });

  it('accepts DESIGN §4 site page fields and validates cover and slug', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'site:images/hero.png',
        filePath: 'src/site/content/assets/images/hero.png',
        scope: 'site',
        logical: 'images/hero.png',
        bytes: 100,
      },
    ];
    Object.assign(input.contents[1].data, {
      summary: '首页摘要',
      cover: { src: 'site:images/hero.png', alt: '首页封面' },
      tags: ['首页'],
      order: 3,
      slug: 'home-page',
    });
    const { diagnostics, model } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    const index = model.pages.find((page) => page.page === 'index');
    expect(index?.data.summary).toBe('首页摘要');
    expect(index?.data.tags).toEqual(['首页']);
    expect(index?.data.order).toBe(3);
    expect(index?.data.slug).toBe('home-page');
    // Site pages still route to the fixed `/`, `/about` and `/clubs` paths.
    expect(model.routes.filter((route) => route.kind === 'site')).toHaveLength(3);
  });

  it('rejects the removed site page description field via strict schema', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[1].data, { description: '旧描述字段' });
    const { diagnostics } = analyzeSite(input);
    const error = diagnostics.find(
      (item) => item.code === 'SCHEMA' && item.file === 'src/site/content/pages/index.mdx',
    );
    expect(error).toBeTruthy();
    expect(error?.field).toBe('description');
  });

  it('validates a site page cover in the site shared scope', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[1].data, {
      cover: { src: 'site:images/missing.png', alt: '缺失封面' },
    });
    const error = analyzeSite(input).diagnostics.find((item) => item.code === 'ASSET_NOT_FOUND');
    expect(error?.file).toBe('src/site/content/pages/index.mdx');
    expect(error?.field).toBe('cover');
  });

  it('rejects an invalid slug on a site page', () => {
    for (const slug of ['', '   ', 'bad/slug']) {
      const input = makeSiteInput();
      Object.assign(input.contents[1].data, { slug });
      const diagnostics = analyzeSite(input).diagnostics;
      const error = diagnostics.find(
        (item) => item.code === 'SLUG' && item.file === 'src/site/content/pages/index.mdx',
      );
      expect(error, `slug=${JSON.stringify(slug)}`).toBeTruthy();
      expect(error?.field).toBe('slug');
    }
  });

  it('reports site page kind and forbidden-field conflicts', () => {
    const wrongKind = makeSiteInput();
    Object.assign(wrongKind.contents[1].data, { kind: 'entry' });
    expect(analyzeSite(wrongKind).diagnostics.some((item) => item.code === 'SITE_PAGE_KIND')).toBe(
      true,
    );

    const forbidden = makeSiteInput();
    Object.assign(forbidden.contents[1].data, { club: 'robotics' });
    const error = analyzeSite(forbidden).diagnostics.find(
      (item) => item.code === 'SITE_PAGE_FORBIDDEN_FIELD',
    );
    expect(error?.file).toBe('src/site/content/pages/index.mdx');
    expect(error?.field).toBe('club');
  });

  it('validates site page examples without routing them', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'site-page',
      filePath: 'src/site/content/_examples/pages/index.mdx',
      analysisFilePath: 'src/site/content/pages/index.mdx',
      example: true,
      data: { kind: 'site-page', page: 'index', title: '示例首页', summary: '仅校验' },
      body: '',
    });
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.pages.filter((page) => page.example)).toHaveLength(1);
    expect(model.routes.filter((route) => route.kind === 'site')).toHaveLength(3);
  });

  it('reports an empty or blank entry slug instead of falling back to the file name', () => {
    for (const slug of ['', '   ', ' open-day ']) {
      const input = makeSiteInput();
      Object.assign(input.contents[0].data, { slug });
      const diagnostics = analyzeSite(input).diagnostics;
      const error = diagnostics.find(
        (item) => item.code === 'SLUG' && item.file?.endsWith('activities/open-day.mdx'),
      );
      expect(error, `slug=${JSON.stringify(slug)}`).toBeTruthy();
      expect(error?.field).toBe('slug');
    }
  });

  it('treats uppercase brand files as structural and rejects non-image icons', () => {
    const png = makeSiteInput();
    png.assetFiles = [
      {
        key: 'site:Brand/icon.png',
        filePath: 'src/site/content/assets/Brand/icon.png',
        scope: 'site',
        logical: 'Brand/icon.png',
        bytes: 100,
      },
    ];
    const pngResult = analyzeSite(png);
    expect(pngResult.diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(pngResult.model.siteIcon?.src).toBe('site:Brand/icon.png');
    expect(
      pngResult.diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);

    const txt = makeSiteInput();
    txt.assetFiles = [
      {
        key: 'site:Brand/icon.txt',
        filePath: 'src/site/content/assets/Brand/icon.txt',
        scope: 'site',
        logical: 'Brand/icon.txt',
        bytes: 100,
      },
    ];
    const txtDiagnostics = analyzeSite(txt).diagnostics;
    expect(txtDiagnostics.some((item) => item.code === 'STRUCTURAL_IMAGE_FORMAT')).toBe(true);
  });

  it('detects structural name ambiguity case-insensitively and ignores extra extensions', () => {
    const ambiguous = makeSiteInput();
    ambiguous.assetFiles = [
      {
        key: 'club:robotics/logo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/logo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'logo.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/Logo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/Logo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'Logo.png',
        bytes: 100,
      },
    ];
    expect(
      analyzeSite(ambiguous).diagnostics.some((item) => item.code === 'STRUCTURAL_AMBIGUOUS'),
    ).toBe(true);

    const extra = makeSiteInput();
    extra.assetFiles = [
      {
        key: 'club:robotics/logo.old.png',
        filePath: 'src/clubs/robotics/content/assets/shared/logo.old.png',
        scope: 'club',
        club: 'robotics',
        logical: 'logo.old.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/logo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/logo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'logo.png',
        bytes: 100,
      },
    ];
    const extraResult = analyzeSite(extra);
    expect(extraResult.model.clubs[0].logo?.src).toBe('club:logo.png');
    expect(extraResult.diagnostics.some((item) => item.code === 'STRUCTURAL_AMBIGUOUS')).toBe(
      false,
    );
    // `logo.old.png` is an ordinary shared asset, not a structural resource.
    expect(
      extraResult.diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' && item.ref === 'club:robotics/logo.old.png',
      ),
    ).toBe(true);
  });

  it('binds members/{id}.* by exact id, including dots, without stealing longer names', () => {
    const input = makeSiteInput();
    (input.clubMetaRaw.robotics as Record<string, unknown>).members = [
      { id: 'foo', name: 'Foo' },
      { id: 'a.b', name: 'AB' },
    ];
    input.assetFiles = [
      {
        key: 'club:robotics/members/foo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/foo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/foo.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/members/foo.bar.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/foo.bar.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/foo.bar.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/members/a.b.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/a.b.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/a.b.png',
        bytes: 100,
      },
    ];
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    const members = model.clubs[0].meta.members;
    expect(members.find((member) => member.id === 'foo')?.avatar?.src).toBe('club:members/foo.png');
    expect(members.find((member) => member.id === 'a.b')?.avatar?.src).toBe('club:members/a.b.png');
  });

  it('omits empty type-list nav targets but keeps other nav diagnostics', () => {
    const input = makeSiteInput();
    (input.clubMetaRaw.robotics as Record<string, unknown>).nav = [
      { label: '工作坊', to: { to: 'type-list', type: 'workshop' } },
    ];
    (input.siteMetaRaw as Record<string, unknown>).nav = [
      {
        label: '摄影工作坊',
        to: { to: 'type-list', type: 'workshop', club: 'photography' },
      },
    ];
    input.clubMetaRaw.photography = {
      name: '摄影社',
      intro: '简介',
      nav: [],
      members: [],
      links: [],
    };
    expect(analyzeSite(input).diagnostics.some((item) => item.code === 'LINK_TARGET')).toBe(false);

    const broken = makeSiteInput();
    (broken.clubMetaRaw.robotics as Record<string, unknown>).nav = [
      { label: '缺失条目', to: { to: 'entry', type: 'activity', id: 'missing' } },
      { label: '不存在社团', to: { to: 'type-list', type: 'activity', club: 'nope' } },
    ];
    expect(
      analyzeSite(broken).diagnostics.filter((item) => item.code === 'LINK_TARGET'),
    ).toHaveLength(2);
  });

  it('keeps explicit content type-list links strict even when the list is empty', () => {
    const input = makeSiteInput();
    input.contents[0].body = "<Link to={{ to: 'type-list', type: 'workshop' }}>工作坊</Link>";
    expect(analyzeSite(input).diagnostics.some((item) => item.code === 'LINK_TARGET')).toBe(true);
  });

  it('exposes resolveNav on createLinkResolver', () => {
    const resolver = createLinkResolver(
      {
        clubs: [{ slug: 'robotics' }, { slug: 'photography' }],
        entries: [
          {
            id: 'open-day',
            slug: 'open-day',
            club: 'robotics',
            type: 'activity' as const,
          },
        ],
      },
      createPathPolicy('/'),
    );
    expect(resolver.resolveNav({ to: 'type-list', type: 'activity' }, 'robotics')).toBe(
      '/robotics/activity',
    );
    expect(resolver.resolveNav({ to: 'type-list', type: 'workshop' }, 'robotics')).toBeUndefined();
    expect(
      resolver.resolveNav({ to: 'type-list', type: 'workshop', club: 'photography' }),
    ).toBeUndefined();
    expect(resolver.resolveNav({ to: 'club-index', club: 'robotics' })).toBe('/robotics');
    expect(() =>
      resolver.resolveNav({ to: 'type-list', type: 'activity', club: 'nope' }),
    ).toThrow();
    // The content-link API stays strict.
    expect(() => resolver.resolve({ to: 'type-list', type: 'workshop' }, 'robotics')).toThrow();
  });

  it('does not count meta seo.ogImage as a shared content owner', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/bg.png',
        filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
        scope: 'club',
        club: 'robotics',
        logical: 'bg.png',
        bytes: 100,
      },
    ];
    (input.clubMetaRaw.robotics as Record<string, unknown>).seo = {
      ogImage: { src: 'club:bg.png', alt: '社团分享图' },
    };
    const { diagnostics } = analyzeSite(input);
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'SHARED_UNUSED' &&
          item.severity === 'warning' &&
          item.ref === 'club:robotics/bg.png',
      ),
    ).toBe(true);
    expect(diagnostics.some((item) => item.code === 'SHARED_SINGLE_REF')).toBe(false);
  });

  it('counts entry and site page seo.ogImage references as content owners', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'site:images/shared.png',
        filePath: 'src/site/content/assets/images/shared.png',
        scope: 'site',
        logical: 'images/shared.png',
        bytes: 100,
      },
    ];
    Object.assign(input.contents[0].data, {
      seo: { ogImage: { src: 'site:images/shared.png', alt: '分享图' } },
    });
    Object.assign(input.contents[2].data, {
      seo: { ogImage: { src: 'site:images/shared.png', alt: '分享图' } },
    });
    const { diagnostics } = analyzeSite(input);
    expect(
      diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);
  });

  it('rejects extra site templates outside the required set', () => {
    const input = makeSiteInput();
    input.templateFiles = {
      site: [...REQUIRED_TEMPLATES, 'extra'],
      clubs: {},
    };
    const error = analyzeSite(input).diagnostics.find((item) => item.code === 'TEMPLATE_UNKNOWN');
    expect(error).toBeTruthy();
    expect(error?.file).toBe('src/site/templates/extra.astro');
  });

  it('reports each unknown schema field separately and preserves nested paths', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[1].data, {
      description: '旧描述字段',
      extra: 1,
      theme: { unknown: '#fff' },
    });
    const fields = analyzeSite(input)
      .diagnostics.filter(
        (item) => item.code === 'SCHEMA' && item.file === 'src/site/content/pages/index.mdx',
      )
      .map((item) => item.field)
      .sort();
    expect(fields).toEqual(['description', 'extra', 'theme.unknown']);
  });

  it('keeps member avatar ambiguity case-sensitive like member ids', () => {
    const distinct = makeSiteInput();
    distinct.assetFiles = [
      {
        key: 'club:robotics/members/Foo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/Foo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/Foo.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/members/foo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/foo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/foo.png',
        bytes: 100,
      },
    ];
    expect(
      analyzeSite(distinct).diagnostics.some((item) => item.code === 'STRUCTURAL_AMBIGUOUS'),
    ).toBe(false);

    const ambiguous = makeSiteInput();
    ambiguous.assetFiles = [
      {
        key: 'club:robotics/members/Foo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/members/Foo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'members/Foo.png',
        bytes: 100,
      },
      {
        key: 'club:robotics/members/Foo.PNG',
        filePath: 'src/clubs/robotics/content/assets/shared/members/Foo.PNG',
        scope: 'club',
        club: 'robotics',
        logical: 'members/Foo.PNG',
        bytes: 100,
      },
    ];
    expect(
      analyzeSite(ambiguous).diagnostics.some((item) => item.code === 'STRUCTURAL_AMBIGUOUS'),
    ).toBe(true);
  });

  it('rejects reserved club directory slugs such as sitemap.xml, 404 and index.html', () => {
    for (const slug of ['sitemap.xml', 'robots.txt', '404', 'index.html', '404.html']) {
      const input = makeSiteInput();
      input.clubMetaRaw[slug] = {
        name: '保留字社团',
        intro: '保留字社团目录',
        nav: [],
        members: [],
        links: [],
      };
      const diagnostics = analyzeSite(input).diagnostics;
      expect(
        diagnostics.some(
          (item) =>
            (item.code === 'CLUB_SLUG_RESERVED' || item.code === 'CLUB_SLUG') &&
            item.file === `src/clubs/${slug}`,
        ),
        `reserved club slug ${slug}`,
      ).toBe(true);
    }
  });

  it('reports entry club/type identity conflicts with the file path', () => {
    const wrongClub = makeSiteInput();
    Object.assign(wrongClub.contents[0].data, { club: 'photography' });
    const clubError = analyzeSite(wrongClub).diagnostics.find(
      (item) => item.code === 'ENTRY_IDENTITY',
    );
    expect(clubError?.file).toBe('src/clubs/robotics/content/entries/activities/open-day.mdx');
    expect(clubError?.field).toBe('club');

    const wrongType = makeSiteInput();
    Object.assign(wrongType.contents[0].data, { type: 'workshop' });
    const typeError = analyzeSite(wrongType).diagnostics.find(
      (item) => item.code === 'ENTRY_IDENTITY',
    );
    expect(typeError?.field).toBe('type');
  });

  it('maps DST gap start times to TIME_FORMAT and accepts fall-back times', () => {
    const gap = makeSiteInput();
    (gap.siteMetaRaw as Record<string, unknown>).timezone = 'America/New_York';
    Object.assign(gap.contents[0].data, { startAt: '2027-03-14 02:30' });
    const gapError = analyzeSite(gap).diagnostics.find((item) => item.code === 'TIME_FORMAT');
    expect(gapError?.file).toBe('src/clubs/robotics/content/entries/activities/open-day.mdx');
    expect(gapError?.field).toBe('startAt');
    expect(gapError?.message).toContain('DST');

    const fallBack = makeSiteInput();
    (fallBack.siteMetaRaw as Record<string, unknown>).timezone = 'America/New_York';
    Object.assign(fallBack.contents[0].data, { startAt: '2027-11-07 01:30' });
    const fallBackCodes = analyzeSite(fallBack)
      .diagnostics.filter((item) => item.severity === 'error')
      .map((item) => item.code);
    expect(fallBackCodes).not.toContain('TIME_FORMAT');
    expect(fallBackCodes).not.toContain('TIME_RANGE');
  });

  it('treats a rich-text club about page as optional and includes it in the model', () => {
    const minimal = analyzeSite(makeSiteInput());
    expect(minimal.model.clubPages).toEqual([]);
    expect(minimal.diagnostics.filter((item) => item.severity === 'error')).toEqual([]);

    const input = makeSiteInput();
    input.contents.push(
      clubAboutContent(
        { summary: '社团介绍摘要', tags: ['介绍'], order: 1 },
        { contentEntry: { marker: 'club-about' } },
      ),
    );
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.clubPages).toHaveLength(1);
    const page = model.clubPages[0];
    expect(page.page).toBe('about');
    expect(page.club).toBe('robotics');
    expect(page.filePath).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(page.data.title).toBe('机器人社介绍');
    expect(page.data.summary).toBe('社团介绍摘要');
    expect(page.contentEntry).toEqual({ marker: 'club-about' });
    // A club page never adds a second club about route.
    expect(
      model.routes.filter((route) => route.kind === 'club' && route.page === 'about'),
    ).toHaveLength(1);
  });

  it('reports club page kind/page/club conflicts and forbids type', () => {
    const wrongKind = makeSiteInput();
    wrongKind.contents.push(clubAboutContent({ kind: 'site-page' }));
    const kindError = analyzeSite(wrongKind).diagnostics.find(
      (item) => item.code === 'CLUB_PAGE_KIND',
    );
    expect(kindError?.file).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(kindError?.field).toBe('kind');

    const wrongPage = makeSiteInput();
    wrongPage.contents.push(clubAboutContent({ page: 'index' }));
    const pageError = analyzeSite(wrongPage).diagnostics.find(
      (item) => item.code === 'CLUB_PAGE_PAGE',
    );
    expect(pageError?.field).toBe('page');

    const wrongClub = makeSiteInput();
    wrongClub.contents.push(clubAboutContent({ club: 'photography' }));
    const clubError = analyzeSite(wrongClub).diagnostics.find(
      (item) => item.code === 'CLUB_PAGE_IDENTITY',
    );
    expect(clubError?.file).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(clubError?.field).toBe('club');

    const forbiddenType = makeSiteInput();
    forbiddenType.contents.push(clubAboutContent({ type: 'activity' }));
    const typeError = analyzeSite(forbiddenType).diagnostics.find(
      (item) => item.code === 'CLUB_PAGE_FORBIDDEN_FIELD',
    );
    expect(typeError?.field).toBe('type');
  });

  it('reports club page schema and slug errors', () => {
    const missingTitle = makeSiteInput();
    missingTitle.contents.push(clubAboutContent({ title: undefined }));
    const titleError = analyzeSite(missingTitle).diagnostics.find(
      (item) =>
        item.code === 'SCHEMA' && item.file === 'src/clubs/robotics/content/pages/about.mdx',
    );
    expect(titleError?.field).toBe('title');

    for (const slug of ['', '   ', 'bad/slug']) {
      const input = makeSiteInput();
      input.contents.push(clubAboutContent({ slug }));
      const slugError = analyzeSite(input).diagnostics.find(
        (item) =>
          item.code === 'SLUG' && item.file === 'src/clubs/robotics/content/pages/about.mdx',
      );
      expect(slugError, `slug=${JSON.stringify(slug)}`).toBeTruthy();
      expect(slugError?.field).toBe('slug');
    }
  });

  it('resolves club page cover in the club and site shared scopes only', () => {
    const bare = makeSiteInput();
    bare.contents.push(clubAboutContent({ cover: { src: 'cover.png', alt: '封面' } }));
    const bareError = analyzeSite(bare).diagnostics.find(
      (item) => item.code === 'ASSET_BARE_REF_SCOPE',
    );
    expect(bareError?.file).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(bareError?.field).toBe('cover');

    const clubShared = makeSiteInput();
    clubShared.assetFiles = [
      {
        key: 'club:robotics/photo.png',
        filePath: 'src/clubs/robotics/content/assets/shared/photo.png',
        scope: 'club',
        club: 'robotics',
        logical: 'photo.png',
        bytes: 100,
      },
    ];
    clubShared.contents.push(clubAboutContent({ cover: { src: 'club:photo.png', alt: '封面' } }));
    expect(analyzeSite(clubShared).diagnostics.filter((item) => item.severity === 'error')).toEqual(
      [],
    );

    const siteShared = makeSiteInput();
    siteShared.assetFiles = [
      {
        key: 'site:images/photo.png',
        filePath: 'src/site/content/assets/images/photo.png',
        scope: 'site',
        logical: 'images/photo.png',
        bytes: 100,
      },
    ];
    siteShared.contents.push(
      clubAboutContent({ cover: { src: 'site:images/photo.png', alt: '封面' } }),
    );
    expect(analyzeSite(siteShared).diagnostics.filter((item) => item.severity === 'error')).toEqual(
      [],
    );
  });

  it('validates club page MDX images and links in the club context', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/body.png',
        filePath: 'src/clubs/robotics/content/assets/shared/body.png',
        scope: 'club',
        club: 'robotics',
        logical: 'body.png',
        bytes: 100,
      },
    ];
    input.contents.push(
      clubAboutContent(
        {},
        {
          body: `<Image src="club:body.png" alt="正文图" />

<Link to={{ to: 'entry', type: 'activity', id: 'open-day' }}>开放日</Link>

<Link to={{ to: 'entry', type: 'activity', id: 'missing' }}>缺失</Link>`,
        },
      ),
    );
    const errors = analyzeSite(input).diagnostics.filter((item) => item.severity === 'error');
    expect(errors.map((item) => item.code)).toEqual(['LINK_TARGET']);
    expect(errors[0]?.file).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(errors[0]?.field).toBe('body');
    expect(errors[0]?.message).toContain('missing');
  });

  it('validates club about examples without routing them or counting shared owners', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/bg.png',
        filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
        scope: 'club',
        club: 'robotics',
        logical: 'bg.png',
        bytes: 100,
      },
    ];
    (input.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:bg.png', alt: '背景' },
    ];
    input.contents.push(
      clubAboutContent(
        { cover: { src: 'club:bg.png', alt: '示例封面' } },
        {
          filePath: 'src/clubs/robotics/content/_examples/pages/about.mdx',
          analysisFilePath: 'src/clubs/robotics/content/pages/about.mdx',
          example: true,
        },
      ),
    );
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.clubPages.filter((page) => page.example)).toHaveLength(1);
    expect(model.clubPages.some((page) => !page.example)).toBe(false);
    expect(
      model.routes.filter((route) => route.kind === 'club' && route.page === 'about'),
    ).toHaveLength(1);
    // The example does not add a second content owner: only the entry counts.
    expect(
      diagnostics.some(
        (item) => item.code === 'SHARED_SINGLE_REF' && item.ref === 'club:robotics/bg.png',
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' && item.ref === 'club:robotics/bg.png',
      ),
    ).toBe(false);
  });

  it('counts a real club about page as a shared content owner', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/bg.png',
        filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
        scope: 'club',
        club: 'robotics',
        logical: 'bg.png',
        bytes: 100,
      },
    ];
    (input.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:bg.png', alt: '背景' },
    ];
    input.contents.push(clubAboutContent({ cover: { src: 'club:bg.png', alt: '社团封面' } }));
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(
      diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);
  });

  it('rejects the removed description field on a club about page', () => {
    const input = makeSiteInput();
    input.contents.push(clubAboutContent({ description: '旧描述字段' }));
    const error = analyzeSite(input).diagnostics.find(
      (item) =>
        item.code === 'SCHEMA' && item.file === 'src/clubs/robotics/content/pages/about.mdx',
    );
    expect(error).toBeTruthy();
    expect(error?.field).toBe('description');
  });

  it('counts a club about seo.ogImage as a shared content owner', () => {
    const ogImage = {
      key: 'club:robotics/og.png',
      filePath: 'src/clubs/robotics/content/assets/shared/og.png',
      scope: 'club' as const,
      club: 'robotics',
      logical: 'og.png',
      bytes: 100,
    };

    const onlyPage = makeSiteInput();
    onlyPage.assetFiles = [ogImage];
    onlyPage.contents.push(
      clubAboutContent({
        seo: { ogImage: { src: 'club:og.png', alt: '社团分享图' } },
      }),
    );
    const onlyPageDiagnostics = analyzeSite(onlyPage).diagnostics;
    expect(onlyPageDiagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(
      onlyPageDiagnostics.some(
        (item) =>
          item.code === 'SHARED_SINGLE_REF' &&
          item.severity === 'warning' &&
          item.ref === 'club:robotics/og.png',
      ),
    ).toBe(true);
    expect(
      onlyPageDiagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' && item.ref === 'club:robotics/og.png',
      ),
    ).toBe(false);

    const pageAndEntry = makeSiteInput();
    pageAndEntry.assetFiles = [ogImage];
    (pageAndEntry.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:og.png', alt: '背景' },
    ];
    pageAndEntry.contents.push(
      clubAboutContent({
        seo: { ogImage: { src: 'club:og.png', alt: '社团分享图' } },
      }),
    );
    const pageAndEntryDiagnostics = analyzeSite(pageAndEntry).diagnostics;
    expect(pageAndEntryDiagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(
      pageAndEntryDiagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);
  });

  it('counts club about body images as shared content owners', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'club:robotics/body.png',
        filePath: 'src/clubs/robotics/content/assets/shared/body.png',
        scope: 'club',
        club: 'robotics',
        logical: 'body.png',
        bytes: 100,
      },
    ];
    (input.contents[0].data as Record<string, unknown>).images = [
      { src: 'club:body.png', alt: '背景' },
    ];
    input.contents.push(
      clubAboutContent({}, { body: '<Image src="club:body.png" alt="正文图" />' }),
    );
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(
      diagnostics.some(
        (item) => item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);
  });
});
