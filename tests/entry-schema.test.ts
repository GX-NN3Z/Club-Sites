import { describe, expect, it } from 'vitest';
import { entrySchema } from '../src/schemas/entries';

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

  it('accepts a valid workshop and timed fields shared with activity', () => {
    expect(
      entrySchema.safeParse({
        ...activity,
        title: '固件工作坊',
        type: 'workshop',
      }).success,
    ).toBe(true);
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
