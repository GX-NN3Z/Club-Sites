import { describe, expect, it } from 'vitest';
import { entrySchema } from '../src/schemas/entries';
import { sitePageSchema } from '../src/schemas/site-pages';

const activity = {
  title: '开放日',
  club: 'robotics',
  type: 'activity',
  startAt: '2027-03-01T14:00:00+08:00',
  cover: { src: 'cover.png', alt: '开放日海报' },
};

describe('entrySchema', () => {
  it('accepts a valid activity and gallery', () => {
    expect(entrySchema.safeParse(activity).success).toBe(true);
    expect(
      entrySchema.safeParse({
        title: '图集',
        club: 'robotics',
        type: 'gallery',
        images: [{ src: 'https://example.com/a.png', alt: 'A' }],
      }).success,
    ).toBe(true);
  });

  it('requires alt for an image reference', () => {
    const result = entrySchema.safeParse({
      ...activity,
      cover: { src: 'cover.png' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields and unknown types', () => {
    expect(entrySchema.safeParse({ ...activity, extra: 1 }).success).toBe(false);
    expect(entrySchema.safeParse({ ...activity, type: 'hackathon' }).success).toBe(false);
  });

  it('still requires startAt for activity entries', () => {
    const { startAt: _startAt, ...withoutStart } = activity;
    expect(entrySchema.safeParse(withoutStart).success).toBe(false);
  });

  it('accepts authors on activity and workshop entries', () => {
    expect(entrySchema.safeParse({ ...activity, authors: ['爱丽丝', '鲍勃'] }).success).toBe(true);
    expect(
      entrySchema.safeParse({
        title: '文创徽章',
        summary: '成员设计的金属徽章',
        club: 'robotics',
        type: 'workshop',
        tags: ['文创'],
        order: 1,
        authors: ['爱丽丝'],
        cover: { src: 'club:logo.png', alt: '文创封面' },
      }).success,
    ).toBe(true);
  });

  it('rejects event fields on workshop entries', () => {
    const base = {
      title: '文创徽章',
      club: 'robotics',
      type: 'workshop',
    };
    const eventFields: [string, unknown][] = [
      ['startAt', '2027-03-01T14:00:00+08:00'],
      ['endAt', '2027-03-01T16:00:00+08:00'],
      ['duration', '2 小时'],
      ['location', '科技楼'],
      ['online', true],
      ['mapLink', 'https://example.com/map'],
      ['hosts', ['社团']],
      ['mentors', ['导师']],
      ['participants', ['成员']],
    ];
    for (const [field, value] of eventFields) {
      expect(
        entrySchema.safeParse({ ...base, [field]: value }).success,
        `workshop 不应接受事件字段 ${field}`,
      ).toBe(false);
    }
  });

  it('keeps authors limited to activity and workshop', () => {
    expect(
      entrySchema.safeParse({
        title: '图集',
        club: 'robotics',
        type: 'gallery',
        images: [{ src: 'https://example.com/a.png', alt: 'A' }],
        authors: ['爱丽丝'],
      }).success,
    ).toBe(false);
  });

  it('requires at least one gallery image', () => {
    expect(
      entrySchema.safeParse({
        title: '图集',
        club: 'robotics',
        type: 'gallery',
        images: [],
      }).success,
    ).toBe(false);
  });
});

describe('sitePageSchema', () => {
  const page = { kind: 'site-page', page: 'index', title: '首页' };

  it('accepts the DESIGN §4 page fields', () => {
    expect(
      sitePageSchema.safeParse({
        ...page,
        summary: '首页摘要',
        cover: { src: 'site:images/hero.png', alt: '首页封面' },
        tags: ['首页'],
        order: 0,
        slug: 'home-page',
        theme: { primary: '#1f6feb' },
        seo: { title: '首页 SEO' },
      }).success,
    ).toBe(true);
    expect(sitePageSchema.safeParse({ ...page, page: 'clubs' }).success).toBe(true);
    expect(sitePageSchema.safeParse({ ...page, page: 'unknown' }).success).toBe(false);
  });

  it('rejects the removed description field', () => {
    expect(sitePageSchema.safeParse({ ...page, description: '旧字段' }).success).toBe(false);
  });

  it('rejects a negative or fractional order and a cover without alt', () => {
    expect(sitePageSchema.safeParse({ ...page, order: -1 }).success).toBe(false);
    expect(sitePageSchema.safeParse({ ...page, order: 1.5 }).success).toBe(false);
    expect(sitePageSchema.safeParse({ ...page, cover: { src: 'site:a.png' } }).success).toBe(false);
  });
});
