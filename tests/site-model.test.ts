import { describe, expect, it } from 'vitest';
import { analyzeSite, validateSite } from '../src/lib/site-model';
import { makeSiteInput, REQUIRED_TEMPLATES } from './helpers/site-input';

describe('site model preflight', () => {
  it('passes a minimal valid site', () => {
    const { diagnostics, model } = analyzeSite(makeSiteInput());
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.entries).toHaveLength(1);
    expect(model.entries[0].id).toBe('open-day');
    expect(model.routes.some((route) => route.kind === 'entry')).toBe(true);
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
    expect(model.pages).toHaveLength(2);
  });

  it('rejects a site page whose frontmatter page disagrees with its path', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[1].data, { page: 'about' });
    const { diagnostics } = analyzeSite(input);
    expect(diagnostics.some((item) => item.code === 'SITE_PAGE_PAGE')).toBe(true);
  });

  it('requires exactly one index and one about site page', () => {
    const missing = makeSiteInput({ contents: makeSiteInput().contents.filter((item) => item.kind === 'entry') });
    expect(analyzeSite(missing).diagnostics.some((item) => item.code === 'SITE_PAGE_MISSING')).toBe(true);

    const base = makeSiteInput();
    const duplicate = makeSiteInput({
      contents: [...base.contents, { ...base.contents[1] }],
    });
    expect(analyzeSite(duplicate).diagnostics.some((item) => item.code === 'SITE_PAGE_DUPLICATE')).toBe(true);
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
      diagnostics.some(
        (item) => item.code === 'SHARED_SINGLE_REF' && item.severity === 'warning',
      ),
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

  it('supports workshop as a timed type without activity-specific branches', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/firmware.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '固件工作坊',
        startAt: '2027-03-08T14:00:00+08:00',
        endAt: '2027-03-08T16:30:00+08:00',
        duration: '2.5 小时',
      },
      body: '',
    });
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    const route = model.routes.find(
      (item) => item.kind === 'entry' && item.type === 'workshop',
    );
    expect(route).toBeTruthy();
    if (route?.kind !== 'entry') throw new Error('wrong route');
    expect(route.id).toBe('firmware');
    expect(route.pathSegments).toEqual(['robotics', 'workshop', 'firmware']);
  });

  it('checks duration against endAt and reports unparseable durations', () => {
    const input = makeSiteInput();
    Object.assign(input.contents[0].data, {
      endAt: '2027-03-01T16:00:00+08:00',
      duration: '1 小时',
    });
    expect(
      analyzeSite(input).diagnostics.some((item) => item.code === 'DURATION_MISMATCH'),
    ).toBe(true);

    (input.contents[0].data as Record<string, unknown>).duration = '两个钟头';
    expect(
      analyzeSite(input).diagnostics.some((item) => item.code === 'DURATION_FORMAT'),
    ).toBe(true);

    (input.contents[0].data as Record<string, unknown>).duration = '2 小时';
    expect(
      analyzeSite(input).diagnostics.filter((item) => item.severity === 'error'),
    ).toEqual([]);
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
    expect(
      analyzeSite(input).diagnostics.filter((item) => item.severity === 'error'),
    ).toEqual([]);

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
    expect(
      analyzeSite(gallery).diagnostics.some((item) => item.code === 'VIDEO_URL'),
    ).toBe(true);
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
    expect(
      model.routes.some((route) => route.kind === 'entry' && route.id === 'demo'),
    ).toBe(false);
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
});
