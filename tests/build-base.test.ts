import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installClubFixtures } from './helpers/club-fixtures';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
let tempRoot = '';
let emptyRoot = '';

async function installRoot(root: string, withClubs: boolean): Promise<void> {
  await cp(join(repoRoot, 'src'), join(root, 'src'), { recursive: true });
  if (withClubs) {
    // The production site tree has no clubs; this build explicitly overlays
    // the test fixtures to keep base-aware club coverage.
    await installClubFixtures(root);
  }
  for (const file of ['tsconfig.json', 'package.json']) {
    await cp(join(repoRoot, file), join(root, file));
  }
  const config = await readFile(join(repoRoot, 'astro.config.ts'), 'utf8');
  await writeFile(
    join(root, 'astro.config.ts'),
    config.replace(
      'site: resolveSiteUrl(),',
      "site: 'https://example.com',\n  base: '/sub/',\n  cacheDir: './.astro-cache',",
    ),
    'utf8',
  );
  await symlink(join(repoRoot, 'node_modules'), join(root, 'node_modules'), 'dir');
  await rm(join(root, 'src/generated/registry.ts'));
}

function runBuild(root: string): void {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    ASTRO_TELEMETRY_DISABLED: '1',
  };
  delete env.BASE_URL;
  // Vitest exposes DEV/PROD/SSR on `process.env`; a clean production build
  // must not inherit them or `import.meta.env.DEV` stays true.
  delete env.DEV;
  delete env.PROD;
  delete env.SSR;
  delete env.MODE;
  delete env.SITE_URL;
  try {
    execFileSync(process.execPath, [join(repoRoot, 'node_modules/astro/bin/astro.mjs'), 'build'], {
      cwd: root,
      env,
      encoding: 'utf8',
      timeout: 120_000,
    });
  } catch (error) {
    throw new Error(
      `astro build failed\n${(error as Error).message}\n${(error as any).stdout ?? ''}\n${(error as any).stderr ?? ''}`,
    );
  }
}

async function allFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

async function htmlPages(root: string): Promise<string[]> {
  const distRoot = join(root, 'dist');
  return (await allFiles(distRoot))
    .filter((file) => file.endsWith('.html'))
    .map((file) =>
      file
        .slice(distRoot.length + 1)
        .split(sep)
        .join('/'),
    )
    .sort();
}

beforeAll(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'club-site-base-'));
  await installRoot(tempRoot, true);
  runBuild(tempRoot);

  emptyRoot = await mkdtemp(join(tmpdir(), 'club-site-base-empty-'));
  await installRoot(emptyRoot, false);
  runBuild(emptyRoot);
}, 240_000);

afterAll(async () => {
  for (const root of [tempRoot, emptyRoot]) {
    if (root) await rm(root, { recursive: true, force: true });
  }
});

describe('base path build', () => {
  it('prefixes brand, nav, canonical and sitemap URLs with the base', async () => {
    const home = await readFile(join(tempRoot, 'dist/index.html'), 'utf8');
    expect(home).toMatch(/<a[^>]*class="site-brand"[^>]*href="\/sub\/"[^>]*>/);
    expect(home).toContain('<link rel="canonical" href="https://example.com/sub/">');
    expect(home).toContain('href="/sub/about"');
    expect(home).toContain('href="/sub/clubs"');

    const clubs = await readFile(join(tempRoot, 'dist/clubs/index.html'), 'utf8');
    expect(clubs).toContain('<h1>社团</h1>');
    expect(clubs).toContain('href="/sub/robotics"');
    expect(clubs).toContain('href="/sub/photography"');

    const club = await readFile(join(tempRoot, 'dist/robotics/index.html'), 'utf8');
    expect(club).toMatch(/<a[^>]*class="site-brand"[^>]*href="\/sub\/"[^>]*>/);
    expect(club).toContain('href="/sub/robotics"');
    expect(club).toContain('<link rel="canonical" href="https://example.com/sub/robotics">');

    const roboticsAbout = await readFile(join(tempRoot, 'dist/robotics/about/index.html'), 'utf8');
    expect(roboticsAbout).toContain('href="/sub/robotics/activity/open-day"');
    expect(roboticsAbout).toContain('我们做什么');
    const photographyAbout = await readFile(
      join(tempRoot, 'dist/photography/about/index.html'),
      'utf8',
    );
    expect(photographyAbout).toContain('我们拍什么');
    expect(photographyAbout).toContain('我们带着相机走进校园和城市');
    expect(photographyAbout).not.toContain('href="/sub/photography/gallery/photo-gallery"');
    expect(photographyAbout).not.toMatch(/\/_astro\/default-cover/);

    const sitemap = await readFile(join(tempRoot, 'dist/sitemap.xml'), 'utf8');
    expect(sitemap).toContain('https://example.com/sub/robotics');
    const robots = await readFile(join(tempRoot, 'dist/robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://example.com/sub/sitemap.xml');
  });

  it('regenerates a missing registry at Astro config setup', async () => {
    const registry = await readFile(join(tempRoot, 'src/generated/registry.ts'), 'utf8');
    expect(registry).toContain('club_workshop');
    // The overlay carries the robotics template override and Badge override.
    expect(registry).toContain("from '../clubs/robotics/templates/club_activity.astro'");
    expect(registry).toContain("from '../clubs/robotics/components/Badge.astro'");
  });

  it('prefixes preloaded font subsets with the base', async () => {
    for (const root of [tempRoot, emptyRoot]) {
      const home = await readFile(join(root, 'dist/index.html'), 'utf8');
      expect(home).toContain('<link rel="preload" href="/sub/generated/fonts/');
      expect(home).toContain("url('/sub/generated/fonts/");
      const fontUrls = [...home.matchAll(/(?:href="|url\(')([^"']*\.woff2)/g)].map(
        (match) => match[1],
      );
      expect(fontUrls.length).toBeGreaterThan(0);
      expect(fontUrls.every((url) => url.startsWith('/sub/generated/fonts/'))).toBe(true);
    }
  });

  it('builds a base-aware 404 page without a canonical link', async () => {
    const notFound = await readFile(join(tempRoot, 'dist/404.html'), 'utf8');
    expect(notFound).toMatch(/<h1[^>]*>这一页没被收进册子<\/h1>/);
    expect(notFound).toMatch(/<a[^>]*href="\/sub\/"[^>]*>\s*返回首页\s*<\/a>/);
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain('<meta name="robots" content="noindex">');
  });
});

describe('site build without clubs', () => {
  it('renders only /, /about, /clubs and the 404 page', async () => {
    expect(await htmlPages(emptyRoot)).toEqual([
      '404.html',
      'about/index.html',
      'clubs/index.html',
      'index.html',
    ]);
  });

  it('keeps demo-club routes, assets and links out of the empty build', async () => {
    const distRoot = join(emptyRoot, 'dist');
    const files = await allFiles(distRoot);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(file, file).not.toMatch(/\/(robotics|photography)\//);
      expect(file, file).not.toContain('tests/fixtures');
    }

    const home = await readFile(join(distRoot, 'index.html'), 'utf8');
    expect(home).not.toContain('机器人社');
    expect(home).not.toContain('摄影社');
    expect(home).not.toContain('/robotics');
    expect(home).not.toContain('/photography');
    // The empty site index shows the club empty state and keeps the type
    // directory out of the page.
    expect(home).toContain('社团正在陆续入驻');
    expect(home).not.toContain('按类型找社团');
    expect(home).not.toContain('id="types"');
    expect(home).toContain('href="/sub/clubs"');

    const clubs = await readFile(join(distRoot, 'clubs/index.html'), 'utf8');
    expect(clubs).toContain('<h1>社团</h1>');
    expect(clubs).toContain('社团正在陆续入驻');
    expect(clubs).toContain('href="/sub/about"');
    expect(clubs).toMatch(/<a[^>]*href="\/sub\/clubs"[^>]*>\s*社团\s*<\/a>/);
    expect(clubs).not.toContain('机器人社');
    expect(clubs).not.toContain('摄影社');
    expect(clubs).not.toContain('/robotics');
    expect(clubs).not.toContain('/photography');

    const about = await readFile(join(distRoot, 'about/index.html'), 'utf8');
    expect(about).not.toContain('机器人社');
    expect(about).not.toContain('摄影社');

    const notFound = await readFile(join(distRoot, '404.html'), 'utf8');
    expect(notFound).toMatch(/<h1[^>]*>这一页没被收进册子<\/h1>/);
    expect(notFound).not.toContain('社团目录');
    expect(notFound).not.toContain('/robotics');
    expect(notFound).not.toContain('/photography');
    expect(notFound).toContain('href="/sub/clubs"');
  });

  it('lists only the site routes in the sitemap and keeps base-aware navigation', async () => {
    const distRoot = join(emptyRoot, 'dist');
    const home = await readFile(join(distRoot, 'index.html'), 'utf8');
    expect(home).toMatch(/<a[^>]*class="site-brand"[^>]*href="\/sub\/"[^>]*>/);
    expect(home).toContain('href="/sub/about"');
    expect(home).toContain('href="/sub/clubs"');
    expect(home).toContain('<h1>南宁三中社团站</h1>');
    expect(home).toContain('<link rel="canonical" href="https://example.com/sub/">');
    // The empty state call to action points at the site about page.
    expect(home).toMatch(/<a[^>]*href="\/sub\/about"[^>]*>\s*先了解这个站点\s*<\/a>/);

    const sitemap = await readFile(join(distRoot, 'sitemap.xml'), 'utf8');
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort();
    expect(locs).toEqual([
      'https://example.com/sub/',
      'https://example.com/sub/about',
      'https://example.com/sub/clubs',
    ]);
    expect(sitemap).not.toContain('robotics');
    expect(sitemap).not.toContain('photography');

    const robots = await readFile(join(distRoot, 'robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://example.com/sub/sitemap.xml');
  });

  it('generates a registry without club template or component overrides', async () => {
    const registry = await readFile(join(emptyRoot, 'src/generated/registry.ts'), 'utf8');
    expect(registry).toContain('club_workshop');
    expect(registry).not.toContain("from '../clubs/");
    expect(registry).not.toContain('"robotics"');
    expect(registry).not.toContain('"photography"');
  });
});
