import { describe, expect, it } from 'vitest';
import { analyzeSite } from '../src/lib/site-model';
import { MAX_IMAGE_BYTES } from '../src/schemas/assets';
import { makeSiteInput } from './helpers/site-input';

const ENTRY_FILE = 'src/clubs/robotics/content/entries/activities/open-day.mdx';

describe('preflight validates MDX body references', () => {
  it('reports an image referenced from an MDX body that does not exist', () => {
    const input = makeSiteInput();
    input.contents[0].body = '<Image src="missing.png" alt="x" />';

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'ASSET_NOT_FOUND',
    );
    expect(error?.file).toBe(ENTRY_FILE);
    expect(error?.field).toBe('body');
    expect(error?.ref).toBe('missing.png');
  });

  it('reports an MDX body Link whose entry target does not exist', () => {
    const input = makeSiteInput();
    input.contents[0].body =
      "<Link to={{ to: 'entry', type: 'activity', id: 'missing' }}>x</Link>";

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'LINK_TARGET',
    );
    expect(error?.file).toBe(ENTRY_FILE);
    expect(error?.field).toBe('body');
    expect(error?.message).toContain('missing');
  });
});

describe('preflight asset and time policy', () => {
  it('rejects an external image host outside the site allowlist', () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).externalImageHosts = ['example.com'];
    Object.assign(input.contents[0].data, {
      images: [{ src: 'https://evil.example/a.png', alt: '非白名单外链' }],
    });

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'ASSET_EXTERNAL_HOST',
    );
    expect(error?.file).toBe(ENTRY_FILE);
    expect(error?.field).toBe('images[0]');
    expect(error?.ref).toBe('https://evil.example/a.png');
  });

  it('reports a content image above MAX_IMAGE_BYTES', () => {
    const input = makeSiteInput();
    input.assetFiles = [
      {
        key: 'entry:robotics/open-day/cover.png',
        filePath: 'src/clubs/robotics/content/assets/entries/open-day/cover.png',
        scope: 'entry',
        club: 'robotics',
        entryId: 'open-day',
        logical: 'cover.png',
        bytes: MAX_IMAGE_BYTES + 1,
      },
    ];
    Object.assign(input.contents[0].data, {
      cover: { src: 'cover.png', alt: '超大封面' },
    });

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'IMAGE_SIZE',
    );
    expect(error?.file).toBe(ENTRY_FILE);
    expect(error?.field).toBe('cover');
    expect(error?.ref).toBe('cover.png');
  });

  it('reports an invalid site timezone', () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).timezone = 'Not/AZone';

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'TIMEZONE',
    );
    expect(error?.file).toBe('src/site/content/meta.yaml');
    expect(error?.field).toBe('timezone');
  });
});

describe('site pages', () => {
  it('accepts .md site pages for index and about', () => {
    const input = makeSiteInput();
    for (const content of input.contents) {
      if (content.kind === 'site-page') {
        content.filePath = content.filePath.replace(/\.mdx$/, '.md');
      }
    }

    const { model, diagnostics } = analyzeSite(input);
    expect(diagnostics.filter((item) => item.severity === 'error')).toEqual([]);
    expect(model.pages).toHaveLength(2);
    expect(model.pages.map((page) => page.page).sort()).toEqual(['about', 'index']);
    expect(model.pages.every((page) => page.filePath.endsWith('.md'))).toBe(true);
    expect(model.routes.filter((route) => route.kind === 'site')).toHaveLength(2);
  });
});
