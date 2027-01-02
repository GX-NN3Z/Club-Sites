import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectRenderedCharset,
  collectSiteCharset,
  formatUnicodeRange,
} from '../src/lib/font-subsets';

const roots: string[] = [];

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'club-site-font-'));
  roots.push(root);
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe('formatUnicodeRange', () => {
  it('merges adjacent code points and keeps gaps separate', () => {
    expect(formatUnicodeRange([0x20, 0x22, 0x21, 0x41, 0x4e2d, 0x1f600])).toBe(
      'U+0020-0022, U+0041, U+4E2D, U+1F600',
    );
    expect(formatUnicodeRange([])).toBe('');
  });
});

describe('font charset scans', () => {
  it('scans source text while skipping drafts and generated files', async () => {
    const root = await tempRoot();
    await mkdir(join(root, 'src/site/content'), { recursive: true });
    await mkdir(join(root, 'src/site/content/_drafts'), { recursive: true });
    await mkdir(join(root, 'src/generated/fonts'), { recursive: true });
    await writeFile(join(root, 'src/site/page.astro'), '<h1>社团</h1>\n', 'utf8');
    await writeFile(join(root, 'src/site/content/_drafts/wip.mdx'), '草稿\n', 'utf8');
    await writeFile(join(root, 'src/generated/fonts/preloads.ts'), '生成文件\n', 'utf8');
    await writeFile(join(root, 'src/site/logo.svg'), '<svg>图像</svg>\n', 'utf8');

    const chars = await collectSiteCharset(root);
    expect(chars).toContain('社');
    expect(chars).toContain('团');
    expect(chars).toContain('<');
    expect(chars).not.toContain('草');
    expect(chars).not.toContain('生');
    expect(chars).not.toContain('图');
  });

  it('scans built HTML pages for the production charset', async () => {
    const root = await tempRoot();
    await mkdir(join(root, 'dist/about'), { recursive: true });
    await writeFile(join(root, 'dist/index.html'), '<p>首页</p>\n', 'utf8');
    await writeFile(join(root, 'dist/about/index.html'), '<p>关于</p>\n', 'utf8');
    await writeFile(
      join(root, 'dist/robots.txt'),
      'Sitemap: https://example.com/sitemap.xml\n',
      'utf8',
    );

    const chars = await collectRenderedCharset(join(root, 'dist'));
    expect(chars).toContain('首');
    expect(chars).toContain('关');
    expect(chars).toContain('于');
    expect(chars).not.toContain('S');
  });
});
