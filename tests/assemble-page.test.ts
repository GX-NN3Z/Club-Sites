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
const activityListRoute: RouteSpec = {
  kind: 'type-list',
  club: 'robotics',
  type: 'activity',
  template: 'club_activity_index',
  pathSegments: ['robotics', 'activity'],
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

  it('excludes site pages from catch-all routes', () => {
    const routes = getCatchAllRoutes(makeModel());
    expect(routes.some((route) => route.kind === 'site')).toBe(false);
    expect(routes.map((route) => route.kind).sort()).toEqual([
      'club',
      'club',
      'entry',
      'type-list',
    ]);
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
    expect(context.seo.description).toBe('活动介绍');
    expect(context.data.meta.intro).toBe('活动介绍');
    expect(context.data.meta.listIntro).toBe('列表说明');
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
});
