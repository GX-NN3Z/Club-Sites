import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
let tempRoot = '';

beforeAll(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'club-site-base-'));
  await cp(join(repoRoot, 'src'), join(tempRoot, 'src'), { recursive: true });
  for (const file of ['tsconfig.json', 'package.json']) {
    await cp(join(repoRoot, file), join(tempRoot, file));
  }
  const config = await readFile(join(repoRoot, 'astro.config.ts'), 'utf8');
  await writeFile(
    join(tempRoot, 'astro.config.ts'),
    config.replace(
      'site: resolveSiteUrl(),',
      "site: 'https://example.com',\n  base: '/sub/',\n  cacheDir: './.astro-cache',",
    ),
    'utf8',
  );
  await symlink(join(repoRoot, 'node_modules'), join(tempRoot, 'node_modules'), 'dir');
  await rm(join(tempRoot, 'src/generated/registry.ts'));
  try {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      ASTRO_TELEMETRY_DISABLED: '1',
    };
    delete env.BASE_URL;
    delete env.MODE;
    delete env.SITE_URL;
    execFileSync(
      process.execPath,
      [join(repoRoot, 'node_modules/astro/bin/astro.mjs'), 'build'],
      {
        cwd: tempRoot,
        env,
        encoding: 'utf8',
        timeout: 120_000,
      },
    );
  } catch (error) {
    throw new Error(
      `astro build failed\n${(error as Error).message}\n${(error as any).stdout ?? ''}\n${(error as any).stderr ?? ''}`,
    );
  }
}, 120_000);

afterAll(async () => {
  if (tempRoot) await rm(tempRoot, { recursive: true, force: true });
});

describe('base path build', () => {
  it('prefixes brand, nav, canonical and sitemap URLs with the base', async () => {
    const home = await readFile(join(tempRoot, 'dist/index.html'), 'utf8');
    expect(home).toContain('<a class="site-brand" href="/sub/">');
    expect(home).toContain('<link rel="canonical" href="https://example.com/sub/">');
    expect(home).toContain('href="/sub/about"');

    const club = await readFile(join(tempRoot, 'dist/robotics/index.html'), 'utf8');
    expect(club).toContain('<a class="site-brand" href="/sub/">');
    expect(club).toContain('href="/sub/robotics"');
    expect(club).toContain('<link rel="canonical" href="https://example.com/sub/robotics">');

    const roboticsAbout = await readFile(
      join(tempRoot, 'dist/robotics/about/index.html'),
      'utf8',
    );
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
  });

  it('builds a base-aware 404 page without a canonical link', async () => {
    const notFound = await readFile(join(tempRoot, 'dist/404.html'), 'utf8');
    expect(notFound).toContain('<h1>页面不存在</h1>');
    expect(notFound).toMatch(/<a href="\/sub\/">返回首页<\/a>/);
    expect(notFound).not.toContain('rel="canonical"');
    expect(notFound).toContain('<meta name="robots" content="noindex">');
  });
});
