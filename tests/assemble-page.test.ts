import { describe, expect, it } from 'vitest';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { analyzeSite } from '../src/lib/site-model';
import {
  assemblePage,
  getCatchAllRoutes,
  getTemplate,
  type AssembleDeps,
  type Registry,
} from '../src/lib/assemble-page';
import { componentNames } from '../src/schemas/component-props';
import { makeSiteInput, REQUIRED_TEMPLATES } from './helpers/site-input';
import type { RouteSpec } from '../src/lib/site-model';

const fake = (() => null) as unknown as AstroComponentFactory;

function fakeRegistry(): Registry {
  return {
    siteTemplates: Object.fromEntries(REQUIRED_TEMPLATES.map((name) => [name, fake])),
    clubTemplates: {},
    siteComponents: Object.fromEntries(componentNames.map((name) => [name, fake])),
    clubComponents: {},
  };
}

function makeModel() {
  const input = makeSiteInput();
  (input.siteMetaRaw as Record<string, unknown>).theme = { primary: '#111111' };
  (input.clubMetaRaw.robotics as Record<string, unknown>).theme = { primary: '#222222' };

  for (const content of input.contents) content.contentEntry = {};
  Object.assign(input.contents[0].data, { theme: { primary: '#333333' } });

  return analyzeSite(input).model;
}

function deps(): AssembleDeps {
  return {
    registry: fakeRegistry(),
    renderContent: async () => ({ Content: fake as any }),
    now: new Date('2027-01-01T00:00:00+08:00'),
    base: '/',
  };
}

const siteIndex: RouteSpec = {
  kind: 'site',
  page: 'index',
  template: 'index',
  pathSegments: [],
};
const clubIndex: RouteSpec = {
  kind: 'club',
  club: 'robotics',
  page: 'index',
  template: 'club_index',
  pathSegments: ['robotics'],
};
const entryRoute: RouteSpec = {
  kind: 'entry',
  club: 'robotics',
  type: 'activity',
  id: 'open-day',
  template: 'club_activity',
  pathSegments: ['robotics', 'activity', 'open-day'],
};
const aboutRoute: RouteSpec = {
  kind: 'site',
  page: 'about',
  template: 'about',
  pathSegments: ['about'],
};
const clubAboutRoute: RouteSpec = {
  kind: 'club',
  club: 'robotics',
  page: 'about',
  template: 'club_about',
  pathSegments: ['robotics', 'about'],
};
const activityListRoute: RouteSpec = {
  kind: 'type-list',
  club: 'robotics',
  type: 'activity',
  template: 'club_activity_index',
  pathSegments: ['robotics', 'activity'],
};
const notFoundRoute: RouteSpec = {
  kind: 'not-found',
  template: 'not_found',
  pathSegments: ['404'],
};

describe('assemblePage', () => {
  it('assembles the site index and narrows upcoming entries', async () => {
    const context = await assemblePage(makeModel(), siteIndex, deps());
    expect(context.kind).toBe('site');
    if (context.kind !== 'site' || context.page !== 'index') throw new Error('wrong context');
    expect(context.data.upcoming.map((entry) => entry.id)).toEqual(['open-day']);
    expect(context.data.recentPast).toEqual([]);
    expect(context.theme.primary).toBe('#111111');
    expect(context.content).toBeTruthy();
  });

  it('assembles the club index with the club theme and default nav replacement', async () => {
    const context = await assemblePage(makeModel(), clubIndex, deps());
    expect(context.kind).toBe('club');
    if (context.kind !== 'club' || context.page !== 'index') throw new Error('wrong context');
    expect(context.club.slug).toBe('robotics');
    expect(context.theme.primary).toBe('#222222');
    expect(context.data.featured).toHaveLength(1);
    expect(context.data.latest).toHaveLength(1);
  });

  it('assembles an entry with entry-level theme and content', async () => {
    const context = await assemblePage(makeModel(), entryRoute, deps());
    expect(context.kind).toBe('entry');
    if (context.kind !== 'entry') throw new Error('wrong context');
    expect(context.entry.title).toBe('开放日');
    expect(context.theme.primary).toBe('#333333');
    expect(context.content).toBeTruthy();
  });

  it('uses club template overrides and falls back to site templates', () => {
    const registry = fakeRegistry();
    const override = (() => null) as unknown as AstroComponentFactory;
    registry.clubTemplates = { robotics: { club_activity: override } };
    expect(getTemplate(registry, entryRoute)).toBe(override);
    expect(getTemplate(registry, clubIndex)).toBe(registry.siteTemplates.club_index);
  });

  it('excludes site pages and the not-found route from catch-all routes', () => {
    const routes = getCatchAllRoutes(makeModel());
    expect(routes.some((route) => route.kind === 'site')).toBe(false);
    expect(routes.some((route) => route.kind === 'not-found')).toBe(false);
    expect(routes.map((route) => route.kind).sort()).toEqual([
      'club',
      'club',
      'entry',
      'type-list',
    ]);
  });

  it('resolves the not-found template from site templates', () => {
    const registry = fakeRegistry();
    expect(getTemplate(registry, notFoundRoute)).toBe(registry.siteTemplates.not_found);
  });

  it('uses the base-aware home href and formatted list dates', async () => {
    const context = await assemblePage(makeModel(), siteIndex, {
      ...deps(),
      base: '/sub/',
    });
    if (context.kind !== 'site' || context.page !== 'index') throw new Error('wrong context');
    expect(context.site.homeHref).toBe('/sub/');
    expect(context.data.upcoming[0].startAt).toBe('2027-03-01T14:00:00+08:00');
    expect(context.data.upcoming[0].startAtLabel).toContain('2027年3月1日');
  });

  it('includes workshop entries in upcoming, latest and workshop list data', async () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/firmware.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '固件工作坊',
        startAt: '2027-03-08T14:00:00+08:00',
      },
      body: '',
    });
    for (const content of input.contents) content.contentEntry = {};
    const model = analyzeSite(input).model;

    const siteContext = await assemblePage(model, siteIndex, deps());
    if (siteContext.kind !== 'site' || siteContext.page !== 'index') {
      throw new Error('wrong context');
    }
    expect(siteContext.data.upcoming.map((entry) => entry.id)).toEqual([
      'open-day',
      'firmware',
    ]);

    const clubContext = await assemblePage(model, clubIndex, deps());
    if (clubContext.kind !== 'club' || clubContext.page !== 'index') {
      throw new Error('wrong context');
    }
    expect(clubContext.data.latest.map((entry) => entry.type)).toEqual([
      'workshop',
      'activity',
    ]);

    const workshopList: RouteSpec = {
      kind: 'type-list',
      club: 'robotics',
      type: 'workshop',
      template: 'club_workshop_index',
      pathSegments: ['robotics', 'workshop'],
    };
    const listContext = await assemblePage(model, workshopList, deps());
    if (listContext.kind !== 'type-list') throw new Error('wrong context');
    expect(listContext.data.entries.map((entry) => entry.id)).toEqual(['firmware']);
  });

  it('uses type intro for SEO and keeps listIntro available for display', async () => {
    const input = makeSiteInput();
    (input.typesMetaRaw as Record<string, unknown>).activity = {
      label: '活动',
      pluralLabel: '活动',
      intro: '活动介绍',
      listIntro: '列表说明',
    };
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, activityListRoute, deps());
    if (context.kind !== 'type-list') throw new Error('wrong context');
    expect(context.seo.description).toBe('机器人社：活动介绍');
    expect(context.data.meta.intro).toBe('活动介绍');
    expect(context.data.meta.listIntro).toBe('列表说明');
  });

  it('prefixes listIntro with the club name when a type has no intro', async () => {
    const input = makeSiteInput();
    (input.typesMetaRaw as Record<string, unknown>).activity = {
      label: '活动',
      pluralLabel: '活动',
      listIntro: '列表说明',
    };
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, activityListRoute, deps());
    if (context.kind !== 'type-list') throw new Error('wrong context');
    expect(context.seo.description).toBe('机器人社：列表说明');
  });

  it('treats an empty intro as missing and falls back to listIntro for type-list SEO', async () => {
    const input = makeSiteInput();
    (input.typesMetaRaw as Record<string, unknown>).activity = {
      label: '活动',
      pluralLabel: '活动',
      intro: '',
      listIntro: '列表说明',
    };
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, activityListRoute, deps());
    if (context.kind !== 'type-list') throw new Error('wrong context');
    expect(context.seo.description).toBe('机器人社：列表说明');
    expect(context.seo.title).toBe('机器人社活动 · 社团展示站');
  });

  it('falls back to the club description when a type has no intro text', async () => {
    const input = makeSiteInput();
    (input.typesMetaRaw as Record<string, unknown>).activity = {
      label: '活动',
      pluralLabel: '活动',
    };
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, activityListRoute, deps());
    if (context.kind !== 'type-list') throw new Error('wrong context');
    expect(context.seo.description).toBe('简介');
  });

  it('uses the club intro as the club about description while club index keeps its SEO description', async () => {
    const input = makeSiteInput();
    (input.clubMetaRaw.robotics as Record<string, unknown>).intro = '社团简介正文';
    (input.clubMetaRaw.robotics as Record<string, unknown>).seo = {
      description: '社团 SEO 描述',
    };
    for (const content of input.contents) content.contentEntry = {};
    const model = analyzeSite(input).model;

    const aboutContext = await assemblePage(model, clubAboutRoute, deps());
    expect(aboutContext.seo.description).toBe('社团简介正文');

    const indexContext = await assemblePage(model, clubIndex, deps());
    expect(indexContext.seo.description).toBe('社团 SEO 描述');
  });

  it('assembles the not-found page with site theme, noindex and no club', async () => {
    const context = await assemblePage(makeModel(), notFoundRoute, deps());
    expect(context.kind).toBe('not-found');
    expect('club' in context).toBe(false);
    expect(context.theme.primary).toBe('#111111');
    expect(context.seo.title).toBe('页面不存在 · 社团展示站');
    expect(context.seo.description).toBe('描述');
    expect(context.seo.noindex).toBe(true);
    expect(context.urls.resolve({ to: 'site-index' })).toBe('/');
    expect(
      context.urls.resolveNav({
        to: 'type-list',
        type: 'workshop',
        club: 'robotics',
      }),
    ).toBeUndefined();
  });

  it('maps site page summary into the SEO description', async () => {
    const input = makeSiteInput();
    for (const content of input.contents) content.contentEntry = {};
    const indexPage = input.contents.find((content) =>
      content.filePath.endsWith('content/pages/index.mdx'),
    );
    const aboutPage = input.contents.find((content) =>
      content.filePath.endsWith('content/pages/about.mdx'),
    );
    if (!indexPage || !aboutPage) throw new Error('fixture pages missing');
    indexPage.data.summary = '首页摘要';
    aboutPage.data.summary = '关于摘要';
    const model = analyzeSite(input).model;

    const indexContext = await assemblePage(model, siteIndex, deps());
    expect(indexContext.seo.description).toBe('首页摘要');

    const aboutContext = await assemblePage(model, aboutRoute, deps());
    expect(aboutContext.seo.description).toBe('关于摘要');
  });

  it('maps entry summary into the SEO description and keeps seo overrides', async () => {
    const input = makeSiteInput();
    for (const content of input.contents) content.contentEntry = {};
    Object.assign(input.contents[0].data, { summary: '活动摘要' });
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, entryRoute, deps());
    expect(context.seo.description).toBe('活动摘要');

    const seoInput = makeSiteInput();
    for (const content of seoInput.contents) content.contentEntry = {};
    Object.assign(seoInput.contents[0].data, {
      summary: '活动摘要',
      seo: { description: '活动 SEO 描述' },
    });
    const seoContext = await assemblePage(analyzeSite(seoInput).model, entryRoute, deps());
    expect(seoContext.seo.description).toBe('活动 SEO 描述');
  });

  it('omits empty type-list items from club nav while keeping other nav items', async () => {
    const input = makeSiteInput();
    (input.clubMetaRaw.robotics as Record<string, unknown>).nav = [
      { label: '首页', to: { to: 'club-index' } },
      { label: '活动', to: { to: 'type-list', type: 'activity' } },
      { label: '工作坊', to: { to: 'type-list', type: 'workshop' } },
      { label: '关于', to: { to: 'club-about' } },
    ];
    for (const content of input.contents) content.contentEntry = {};
    const model = analyzeSite(input).model;

    const context = await assemblePage(model, entryRoute, deps());
    if (context.kind !== 'entry') throw new Error('wrong context');
    expect(context.club.nav).toEqual([
      { label: '首页', href: '/robotics' },
      { label: '活动', href: '/robotics/activity' },
      { label: '关于', href: '/robotics/about' },
    ]);
    // PageServices.urls exposes the same nav resolver with the page's club.
    expect(context.urls.resolveNav({ to: 'type-list', type: 'workshop' })).toBeUndefined();
    expect(context.urls.resolveNav({ to: 'type-list', type: 'activity' })).toBe(
      '/robotics/activity',
    );
  });

  it('omits empty type-list items from site nav even when they name a club explicitly', async () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).nav = [
      { label: '首页', to: { to: 'site-index' } },
      { label: '关于', to: { to: 'site-about' } },
      { label: '机器人社活动', to: { to: 'type-list', type: 'activity', club: 'robotics' } },
      { label: '机器人社工作坊', to: { to: 'type-list', type: 'workshop', club: 'robotics' } },
    ];
    for (const content of input.contents) content.contentEntry = {};
    const model = analyzeSite(input).model;

    const context = await assemblePage(model, siteIndex, deps());
    if (context.kind !== 'site' || context.page !== 'index') throw new Error('wrong context');
    expect(context.site.nav).toEqual([
      { label: '首页', href: '/' },
      { label: '关于', href: '/about' },
      { label: '机器人社活动', href: '/robotics/activity' },
    ]);
  });

  it('keeps SEO titles distinct across site, club, list and entry pages', async () => {
    const model = makeModel();

    const siteIndexContext = await assemblePage(model, siteIndex, deps());
    expect(siteIndexContext.seo.title).toBe('首页 · 社团展示站');

    const siteAboutContext = await assemblePage(model, aboutRoute, deps());
    expect(siteAboutContext.seo.title).toBe('关于 · 社团展示站');

    const clubIndexContext = await assemblePage(model, clubIndex, deps());
    expect(clubIndexContext.seo.title).toBe('机器人社 · 社团展示站');

    const clubAboutContext = await assemblePage(model, clubAboutRoute, deps());
    expect(clubAboutContext.seo.title).toBe('关于 机器人社 · 社团展示站');
    expect(clubAboutContext.seo.description).toBe('简介');

    const listContext = await assemblePage(model, activityListRoute, deps());
    expect(listContext.seo.title).toBe('机器人社活动 · 社团展示站');

    const entryContext = await assemblePage(model, entryRoute, deps());
    expect(entryContext.seo.title).toBe('开放日 · 社团展示站');
  });

  it('resolves entry attachments and external videos into page media', async () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'entry:robotics/open-day/agenda.txt',
        filePath: 'src/clubs/robotics/content/assets/entries/open-day/agenda.txt',
        scope: 'entry',
        club: 'robotics',
        entryId: 'open-day',
        logical: 'agenda.txt',
        bytes: 12,
        url: '/_astro/agenda.txt',
      },
    ];
    Object.assign(input.contents[0].data, {
      videos: [{ src: 'https://example.com/recap.mp4', title: '回顾' }],
      attachments: [{ src: 'agenda.txt', label: '日程' }],
    });
    input.contents[0].contentEntry = {};
    const context = await assemblePage(analyzeSite(input).model, entryRoute, deps());
    if (context.kind !== 'entry') throw new Error('wrong context');
    expect(context.media.attachments).toEqual([{ src: '/_astro/agenda.txt', label: '日程' }]);
    expect(context.media.videos).toEqual([
      { src: 'https://example.com/recap.mp4', title: '回顾', poster: undefined },
    ]);
  });

  it('resolves site icon and og:image URLs at their source layer', async () => {
    const input = makeSiteInput();
    input.siteMetaRaw = {
      ...(input.siteMetaRaw as Record<string, unknown>),
      seo: {
        ogImage: { src: 'site:brand/icon.svg', alt: '站点图标' },
      },
    };
    input.assetFiles = [
      {
        key: 'site:brand/icon.svg',
        filePath: 'src/site/content/assets/brand/icon.svg',
        scope: 'site',
        logical: 'brand/icon.svg',
        bytes: 100,
        image: {
          src: '/_astro/icon.svg',
          width: 32,
          height: 32,
          format: 'svg',
        } as any,
      },
    ];
    for (const content of input.contents) content.contentEntry = {};
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, siteIndex, deps());
    expect(context.site.icon).toBe('/_astro/icon.svg');
    expect(context.seo.ogImageUrl).toBe('/_astro/icon.svg');
  });

  it('requires content for the site about page', async () => {
    const model = analyzeSite(makeSiteInput()).model;
    await expect(assemblePage(model, aboutRoute, deps())).rejects.toThrow('about');
  });

  it('assembles the club about page without a rich-text file from club meta', async () => {
    const context = await assemblePage(makeModel(), clubAboutRoute, deps());
    if (context.kind !== 'club' || context.page !== 'about') {
      throw new Error('wrong context');
    }
    expect(context.club.slug).toBe('robotics');
    expect(context.seo.title).toBe('关于 机器人社 · 社团展示站');
    expect(context.seo.description).toBe('简介');
    expect(context.theme.primary).toBe('#222222');
    expect(context.content).toBeUndefined();
    expect(context.data.members).toEqual([]);
    expect(context.data.links).toEqual([]);
  });

  it('assembles a rich-text club about page with page meta overrides and content', async () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).theme = { primary: '#111111' };
    (input.clubMetaRaw.robotics as Record<string, unknown>).theme = { primary: '#222222' };
    (input.clubMetaRaw.robotics as Record<string, unknown>).members = [
      { id: 'alice', name: '爱丽丝' },
    ];
    (input.clubMetaRaw.robotics as Record<string, unknown>).links = [
      { label: '官网', href: 'https://example.com/robotics' },
    ];
    input.contents.push({
      kind: 'club-page',
      filePath: 'src/clubs/robotics/content/pages/about.mdx',
      data: {
        kind: 'club-page',
        page: 'about',
        club: 'robotics',
        title: '机器人社的故事',
        summary: '富文本社团介绍',
        theme: { primary: '#444444' },
        seo: {
          title: '关于机器人社',
          description: '社团 SEO 描述',
          noindex: true,
        },
      },
      body: '# 关于',
      contentEntry: {},
    });
    const model = analyzeSite(input).model;

    const aboutContext = await assemblePage(model, clubAboutRoute, deps());
    if (aboutContext.kind !== 'club' || aboutContext.page !== 'about') {
      throw new Error('wrong context');
    }
    expect(aboutContext.club.slug).toBe('robotics');
    expect(aboutContext.seo.title).toBe('关于机器人社 · 社团展示站');
    expect(aboutContext.seo.description).toBe('社团 SEO 描述');
    expect(aboutContext.seo.noindex).toBe(true);
    expect(aboutContext.theme.primary).toBe('#444444');
    expect(aboutContext.content).toBeTruthy();
    expect(aboutContext.data.members.map((member) => member.id)).toEqual(['alice']);
    expect(aboutContext.data.links).toEqual([
      { label: '官网', href: 'https://example.com/robotics' },
    ]);

    // The club index ignores the about page meta.
    const indexContext = await assemblePage(model, clubIndex, deps());
    if (indexContext.kind !== 'club' || indexContext.page !== 'index') {
      throw new Error('wrong context');
    }
    expect(indexContext.seo.title).toBe('机器人社 · 社团展示站');
    expect(indexContext.seo.description).toBe('简介');
    expect(indexContext.theme.primary).toBe('#222222');
  });

  it('falls back to the club intro when the club about summary is empty', async () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'club-page',
      filePath: 'src/clubs/robotics/content/pages/about.mdx',
      data: {
        kind: 'club-page',
        page: 'about',
        club: 'robotics',
        title: '富文本社团介绍',
        summary: '',
      },
      body: '',
      contentEntry: {},
    });
    const model = analyzeSite(input).model;
    const context = await assemblePage(model, clubAboutRoute, deps());
    if (context.kind !== 'club' || context.page !== 'about') {
      throw new Error('wrong context');
    }
    expect(context.seo.title).toBe('富文本社团介绍 · 社团展示站');
    expect(context.seo.description).toBe('简介');
    expect(context.content).toBeTruthy();
  });
});
