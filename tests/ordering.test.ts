import { describe, expect, it } from 'vitest';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { analyzeSite, type RouteSpec } from '../src/lib/site-model';
import { assemblePage, type AssembleDeps, type Registry } from '../src/lib/assemble-page';
import { componentNames } from '../src/schemas/component-props';
import { makeSiteInput, REQUIRED_TEMPLATES } from './helpers/site-input';

const fake = (() => null) as unknown as AstroComponentFactory;

function fakeRegistry(): Registry {
  return {
    siteTemplates: Object.fromEntries(REQUIRED_TEMPLATES.map((name) => [name, fake])),
    clubTemplates: {},
    siteComponents: Object.fromEntries(componentNames.map((name) => [name, fake])),
    clubComponents: {},
  };
}

function deps(): AssembleDeps {
  return {
    registry: fakeRegistry(),
    renderContent: async () => ({ Content: fake as any, headings: [] }),
    now: new Date('2027-01-01T00:00:00+08:00'),
    base: '/',
  };
}

const clubIndex: RouteSpec = {
  kind: 'club',
  club: 'robotics',
  page: 'index',
  template: 'club_index',
  pathSegments: ['robotics'],
};

const activityList: RouteSpec = {
  kind: 'type-list',
  club: 'robotics',
  type: 'activity',
  template: 'club_activity_index',
  pathSegments: ['robotics', 'activity'],
};

function makeOrderedModel() {
  const input = makeSiteInput();
  const pages = input.contents.filter((content) => content.kind === 'site-page');
  input.contents = [
    {
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/activities/first.mdx',
      data: {
        club: 'robotics',
        type: 'activity',
        title: '人工优先',
        startAt: '2027-03-01T10:00:00+08:00',
        order: 1,
      },
      body: '',
    },
    {
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/activities/second.mdx',
      data: {
        club: 'robotics',
        type: 'activity',
        title: '较新但靠后',
        startAt: '2027-03-09T10:00:00+08:00',
        order: 2,
      },
      body: '',
    },
    {
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/workshop.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '文创徽章',
        order: 0,
        authors: ['爱丽丝'],
      },
      body: '',
    },
    {
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/workshops/print.mdx',
      data: {
        club: 'robotics',
        type: 'workshop',
        title: '文创印刷品',
        order: 5,
      },
      body: '',
    },
    {
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/galleries/gallery.yaml',
      data: {
        club: 'robotics',
        type: 'gallery',
        title: '图集',
        order: 10,
        images: [{ src: 'https://example.com/a.png', alt: 'A' }],
      },
    },
    ...pages,
  ];

  const { model, diagnostics } = analyzeSite(input);
  expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
  return model;
}

describe('manual ordering and latest selection', () => {
  it('orders featured and type-list entries by order before start time', async () => {
    const model = makeOrderedModel();

    const clubContext = await assemblePage(model, clubIndex, deps());
    if (clubContext.kind !== 'club' || clubContext.page !== 'index') {
      throw new Error('wrong context');
    }
    expect(clubContext.data.featured.map((entry) => entry.id)).toEqual([
      'workshop',
      'first',
      'second',
      'print',
      'gallery',
    ]);

    const listContext = await assemblePage(model, activityList, deps());
    if (listContext.kind !== 'type-list') throw new Error('wrong context');
    expect(listContext.data.entries.map((entry) => entry.id)).toEqual(['first', 'second']);

    const workshopList: RouteSpec = {
      kind: 'type-list',
      club: 'robotics',
      type: 'workshop',
      template: 'club_workshop_index',
      pathSegments: ['robotics', 'workshop'],
    };
    const workshopContext = await assemblePage(model, workshopList, deps());
    if (workshopContext.kind !== 'type-list') throw new Error('wrong context');
    expect(workshopContext.data.entries.map((entry) => entry.id)).toEqual(['workshop', 'print']);
  });

  it('orders latest by start time descending and excludes non-latest types', async () => {
    const model = makeOrderedModel();

    const context = await assemblePage(model, clubIndex, deps());
    if (context.kind !== 'club' || context.page !== 'index') {
      throw new Error('wrong context');
    }
    expect(context.data.latest.map((entry) => entry.id)).toEqual(['second', 'first']);
    expect(context.data.latest.some((entry) => entry.type === 'gallery')).toBe(false);
    expect(context.data.latest.some((entry) => entry.type === 'workshop')).toBe(false);
  });
});
