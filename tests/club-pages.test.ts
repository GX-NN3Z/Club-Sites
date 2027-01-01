import { describe, expect, it } from 'vitest';
import { analyzeSite } from '../src/lib/site-model';
import { canonicalContentPath } from '../src/lib/site-files';
import { clubPageSchema } from '../src/schemas/club-pages';
import { makeSiteInput } from './helpers/site-input';

describe('club about page schema', () => {
  const base = {
    kind: 'club-page' as const,
    page: 'about' as const,
    club: 'robotics',
    title: '关于机器人社',
  };

  it('accepts the DESIGN page fields', () => {
    expect(
      clubPageSchema.safeParse({
        ...base,
        summary: '社团介绍',
        cover: { src: 'club:photo.png', alt: '社团封面' },
        tags: ['介绍'],
        order: 0,
        slug: 'about-club',
        theme: { primary: '#1f6feb' },
        seo: { title: '关于机器人社' },
      }).success,
    ).toBe(true);
  });

  it('requires title and club and rejects type/page mismatches', () => {
    const withoutTitle: Record<string, unknown> = { ...base };
    delete withoutTitle.title;
    expect(clubPageSchema.safeParse(withoutTitle).success).toBe(false);
    expect(clubPageSchema.safeParse({ ...base, club: '' }).success).toBe(false);
    expect(clubPageSchema.safeParse({ ...base, page: 'index' }).success).toBe(false);
    expect(clubPageSchema.safeParse({ ...base, type: 'activity' }).success).toBe(false);
    expect(clubPageSchema.safeParse({ ...base, description: '旧字段' }).success).toBe(false);
  });
});

describe('club about page paths', () => {
  it('maps _examples/pages back to the canonical club pages path', () => {
    expect(
      canonicalContentPath('src/clubs/robotics/content/_examples/pages/about.mdx'),
    ).toBe('src/clubs/robotics/content/pages/about.mdx');
    expect(canonicalContentPath('src/site/content/_examples/pages/index.mdx')).toBe(
      'src/site/content/pages/index.mdx',
    );
    expect(
      canonicalContentPath(
        'src/clubs/robotics/content/_examples/entries/activities/demo.mdx',
      ),
    ).toBe('src/clubs/robotics/content/entries/activities/demo.mdx');
  });

  it('reports CONTENT_UNKNOWN for a non-about file under clubs/*/content/pages', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'club-page',
      filePath: 'src/clubs/robotics/content/pages/other.mdx',
      data: {
        kind: 'club-page',
        page: 'about',
        club: 'robotics',
        title: '其他页面',
      },
      body: '',
    });
    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'CONTENT_UNKNOWN',
    );
    expect(error?.file).toBe('src/clubs/robotics/content/pages/other.mdx');
    expect(error?.message).toContain('社团页');
  });

  it('accepts a Markdown (.md) club about page', () => {
    const input = makeSiteInput();
    input.contents.push({
      kind: 'club-page',
      filePath: 'src/clubs/robotics/content/pages/about.md',
      data: {
        kind: 'club-page',
        page: 'about',
        club: 'robotics',
        title: 'Markdown 社团介绍',
      },
      body: '纯 Markdown 正文',
    });
    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.clubPages).toHaveLength(1);
    expect(model.clubPages[0]?.filePath).toBe(
      'src/clubs/robotics/content/pages/about.md',
    );
  });
});
