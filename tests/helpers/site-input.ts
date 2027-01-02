import { componentNames } from '../../src/schemas/component-props';
import type { RawSiteInput } from '../../src/lib/site-files';

export const REQUIRED_TEMPLATES = [
  'index',
  'about',
  'clubs',
  'not_found',
  'club_index',
  'club_about',
  'club_activity',
  'club_activity_index',
  'club_workshop',
  'club_workshop_index',
  'club_gallery',
  'club_gallery_index',
];

export function makeSiteInput(overrides: Partial<RawSiteInput> = {}): RawSiteInput {
  return {
    root: '/tmp/club-site-fixture',
    siteMetaRaw: {
      name: '社团展示站',
      description: '描述',
      timezone: 'Asia/Shanghai',
      nav: [],
      externalImageHosts: [],
    },
    typesMetaRaw: {
      activity: { label: '活动', pluralLabel: '活动' },
      workshop: { label: '文创', pluralLabel: '文创' },
      gallery: { label: '图库', pluralLabel: '图库' },
    },
    clubMetaRaw: {
      robotics: {
        name: '机器人社',
        intro: '简介',
        nav: [],
        members: [],
        links: [],
      },
    },
    contents: [
      {
        kind: 'entry',
        filePath: 'src/clubs/robotics/content/entries/activities/open-day.mdx',
        data: {
          club: 'robotics',
          type: 'activity',
          title: '开放日',
          startAt: '2027-03-01T14:00:00+08:00',
        },
        body: '',
      },
      {
        kind: 'site-page',
        filePath: 'src/site/content/pages/index.mdx',
        data: { kind: 'site-page', page: 'index', title: '首页' },
        body: '',
      },
      {
        kind: 'site-page',
        filePath: 'src/site/content/pages/about.mdx',
        data: { kind: 'site-page', page: 'about', title: '关于' },
        body: '',
      },
      {
        kind: 'site-page',
        filePath: 'src/site/content/pages/clubs.mdx',
        data: { kind: 'site-page', page: 'clubs', title: '社团' },
        body: '',
      },
    ],
    assetFiles: [],
    imageMetadata: new Map(),
    assetUrls: new Map(),
    templateFiles: { site: [...REQUIRED_TEMPLATES], clubs: {} },
    componentFiles: { site: [...componentNames], clubs: {} },
    ...overrides,
  };
}
