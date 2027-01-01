import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
let tempRoot = '';
let buildOutput = '';

async function allFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

async function htmlFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name === 'index.html')
    .map((entry) => join(entry.parentPath, entry.name));
}

async function writeFixture(relative: string, content: string): Promise<void> {
  const target = join(tempRoot, relative);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content, 'utf8');
}

function replaceOnce(contents: string, from: string, to: string): string {
  if (!contents.includes(from)) {
    throw new Error(`fixture replacement target not found: ${from}`);
  }
  return contents.replace(from, to);
}

beforeAll(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'club-site-build-'));
  await cp(join(repoRoot, 'src'), join(tempRoot, 'src'), { recursive: true });
  for (const file of ['tsconfig.json', 'package.json']) {
    await cp(join(repoRoot, file), join(tempRoot, file));
  }
  const config = await readFile(join(repoRoot, 'astro.config.ts'), 'utf8');
  await writeFile(
    join(tempRoot, 'astro.config.ts'),
    config.replace(
      "site: 'https://example.com',",
      "site: 'https://example.com',\n  cacheDir: './.astro-cache',",
    ),
    'utf8',
  );
  await symlink(join(repoRoot, 'node_modules'), join(tempRoot, 'node_modules'), 'dir');

  // Uppercase image extensions must be indexed too; otherwise preflight passes
  // and the build fails later with missing image metadata.
  await cp(
    join(tempRoot, 'src/clubs/robotics/content/assets/entries/open-day/cover.png'),
    join(tempRoot, 'src/clubs/robotics/content/assets/entries/open-day/COVER2.PNG'),
  );
  const openDayPath = join(
    tempRoot,
    'src/clubs/robotics/content/entries/activities/open-day.mdx',
  );
  const openDayContent = await readFile(openDayPath, 'utf8');
  // GFM tables and footnotes must render through the production MDX pipeline,
  // not merely pass validation; append them to an entry body in the temp copy.
  const gfmBlock = [
    '',
    '| 列A | 列B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '参考[^1]',
    '',
    '[^1]: 脚注正文',
    '',
  ].join('\n');
  await writeFile(
    openDayPath,
    `${replaceOnce(
      openDayContent,
      '  src: cover.png\n  alt: 机器人开放日海报\nimages:',
      '  src: COVER2.PNG\n  alt: 机器人开放日海报\nimages:',
    )}${gfmBlock}`,
    'utf8',
  );

  // Test-only probe: proves the content loader actually persists path-derived
  // fields for both entries and site pages. It is not part of the real site.
  await writeFile(
    join(tempRoot, 'src/pages/debug-content.astro'),
    `---
import { getCollection } from 'astro:content';
const entries = await getCollection('content');
---
<pre>{JSON.stringify(entries.map((entry) => ({ filePath: entry.filePath, data: entry.data })))}</pre>
`,
    'utf8',
  );

  // A draft image outside the model must never reach the Vite image pipeline.
  await mkdir(join(tempRoot, 'src/clubs/robotics/content/assets/entries/_secret'), { recursive: true });
  await writeFile(
    join(tempRoot, 'src/clubs/robotics/content/assets/entries/_secret/leak.png'),
    'not a png',
    'utf8',
  );

  // An entry whose slug is `about` must stay at its type route and must not
  // replace the site about page (nor the club about page).
  await writeFixture(
    'src/clubs/robotics/content/entries/activities/about.mdx',
    `---
title: 活动 about 条目
summary: 同名的条目只占自己的路由，不能替换站点 about。
startAt: '2027-03-02T10:00:00+08:00'
order: 90
---

这个条目的 slug 是 about，但它生成 /robotics/activity/about，不是 /about。
`,
  );

  // Nav items pointing at a type with no published entries must be omitted.
  const photographyMetaPath = join(tempRoot, 'src/clubs/photography/meta.yaml');
  const photographyMeta = await readFile(photographyMetaPath, 'utf8');
  await writeFile(
    photographyMetaPath,
    replaceOnce(
      photographyMeta,
      '  - label: 关于\n    to:\n      to: club-about\n',
      '  - label: 关于\n    to:\n      to: club-about\n  - label: 工作坊\n    to:\n      to: type-list\n      type: workshop\n',
    ),
    'utf8',
  );

  // A site-level nav item that names the club explicitly must be omitted too.
  const siteMetaPath = join(tempRoot, 'src/site/content/meta.yaml');
  const siteMeta = await readFile(siteMetaPath, 'utf8');
  await writeFile(
    siteMetaPath,
    replaceOnce(
      siteMeta,
      '      to: site-about\nfooter:',
      '      to: site-about\n  - label: 摄影社工作坊\n    to:\n      to: type-list\n      type: workshop\n      club: photography\nfooter:',
    ),
    'utf8',
  );

  // Examples are validated but never become routes or replace real pages;
  // drafts and archives are not even parsed, so invalid frontmatter is fine.
  await writeFixture(
    'src/site/content/_examples/pages/index.mdx',
    `---
title: 示例首页
summary: 示例页面只参与校验，不生成路由也不替换真实首页。
---
这段示例正文不应该出现在真实站点中。
`,
  );
  await writeFixture(
    'src/clubs/robotics/content/_archive/old.mdx',
    `---
title: [未闭合的 YAML
---
归档内容不参与构建，坏 frontmatter 也应被忽略。
`,
  );
  await writeFixture(
    'src/site/content/_drafts/wip.mdx',
    `---
title: [未闭合的 YAML
---
草稿内容不参与构建，坏 frontmatter 也应被忽略。
`,
  );

  // The registry is generated by the Astro config integration; a missing
  // checked-in file must not break a build.
  await rm(join(tempRoot, 'src/generated/registry.ts'));

  try {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      ASTRO_TELEMETRY_DISABLED: '1',
    };
    delete env.BASE_URL;
    delete env.MODE;
    buildOutput = execFileSync(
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

async function readPage(relative: string): Promise<string> {
  return readFile(join(tempRoot, 'dist', relative), 'utf8');
}

describe('vertical slice build', () => {
  // 17 = 16 pages from the repository content + 1 `activities/about.mdx`
  // fixture entry. The test-only debug-content probe is excluded.
  it('builds 17 application pages (16 repository pages + 1 about fixture entry) plus the probe', async () => {
    const files = await htmlFiles(join(tempRoot, 'dist'));
    const appPages = files.filter((file) => !file.includes('debug-content'));
    expect(appPages).toHaveLength(17);
    expect(files.some((file) => file.includes('debug-content'))).toBe(true);
    expect(buildOutput).toContain('Complete!');
  });

  it('persists loader-injected club/type and site-page kind/page', async () => {
    const html = await readPage('debug-content/index.html');
    const data = html.replace(/&quot;/g, '"');
    expect(data).toContain('"club":"robotics"');
    expect(data).toContain('"type":"activity"');
    expect(data).toContain('"kind":"site-page"');
    expect(data).toContain('"page":"index"');
    expect(data).not.toContain('_examples');
    expect(data).not.toContain('_archive');
    expect(data).not.toContain('_drafts');
    expect(data).not.toContain('_draft');
  });

  it('uses the robotics Badge and template overrides while photography falls back to site', async () => {
    const robotics = await readPage('robotics/activity/open-day/index.html');
    expect(robotics).toMatch(/class="[^"]*\bbadge-robotics\b[^"]*"/);
    expect(robotics).toMatch(/class="[^"]*\bactivity-template--robotics\b[^"]*"/);
    expect(robotics).not.toContain('· 机器人社');
    expect(robotics).not.toContain('机器人社活动模板');
    expect(robotics).not.toContain('社团覆盖');

    const photography = await readPage('photography/activity/photo-walk/index.html');
    expect(photography).not.toMatch(/class="[^"]*\bbadge-robotics\b[^"]*"/);
    expect(photography).not.toMatch(/class="[^"]*\bactivity-template--robotics\b[^"]*"/);

    const workshop = await readPage('robotics/workshop/firmware-lab/index.html');
    expect(workshop).toMatch(/class="[^"]*\bbadge-robotics\b[^"]*"/);
    expect(workshop).not.toMatch(/class="[^"]*\bactivity-template--robotics\b[^"]*"/);
  });

  it('leaves no test-only data-* hooks in the production HTML', async () => {
    const hook = /\sdata-(?:badge|external|gallery|timeline|tabs|code-block|cta|layout|table|field|template|template-override)=/;
    for (const file of await htmlFiles(join(tempRoot, 'dist'))) {
      const html = await readFile(file, 'utf8');
      expect(html, file).not.toMatch(hook);
    }
  });

  it('renders local images through the optimized pipeline and external images as plain img', async () => {
    const gallery = await readPage('robotics/gallery/robot-gallery/index.html');
    expect(gallery).toMatch(/\/_astro\/local\.[A-Za-z0-9_-]+\.webp/);
    expect(gallery).toMatch(/<img[^>]*src="https:\/\/picsum\.photos\/seed\/robot-gallery\/640\/360"/);
    expect(gallery).not.toContain('data-external=');

    // The uppercase COVER2.PNG is referenced by the fixture. Vite may dedupe
    // its emitted filename with an identical asset, but the build only
    // succeeds if its image metadata was indexed and optimized.
    const openDay = await readPage('robotics/activity/open-day/index.html');
    expect(openDay).toMatch(/\/_astro\/[^"\s]+\.webp/);

    const photoWalk = await readPage('photography/activity/photo-walk/index.html');
    expect(photoWalk).toMatch(/\/_astro\/cover\.[A-Za-z0-9_-]+\.webp/);
    expect(photoWalk).toMatch(/<img[^>]*src="https:\/\/picsum\.photos\/seed\/photo-body\/640\/360"/);
  });

  it('does not build drafts, archive or underscore-prefixed files', async () => {
    const files = await htmlFiles(join(tempRoot, 'dist'));
    expect(files.some((file) => file.includes('/_draft'))).toBe(false);
    expect(files.some((file) => file.includes('/idea/'))).toBe(false);
    expect(files.some((file) => file.includes('/_drafts/'))).toBe(false);
    expect(files.some((file) => file.includes('/_archive/'))).toBe(false);
    expect(files.some((file) => file.includes('/old/'))).toBe(false);
    expect(files.some((file) => file.includes('/wip/'))).toBe(false);
    expect(files.some((file) => file.includes('example-activity'))).toBe(false);
  });

  it('does not allow an entry to replace the site or club about page', async () => {
    const entry = await readPage('robotics/activity/about/index.html');
    expect(entry).toContain('活动 about 条目');

    const about = await readPage('about/index.html');
    expect(about).toContain('关于社团展示站');
    expect(about).toContain('<title>关于 · 社团展示站</title>');
    expect(about).not.toContain('活动 about 条目');

    const clubAbout = await readPage('robotics/about/index.html');
    expect(clubAbout).toContain('关于 机器人社');
    expect(clubAbout).not.toContain('活动 about 条目');
  });

  it('builds the workshop type with shared event rendering', async () => {
    const workshop = await readPage('robotics/workshop/firmware-lab/index.html');
    expect(workshop).toContain('机器人固件工作坊');
    expect(workshop).toContain('时长：2.5 小时');
    expect(workshop).toContain('参与：社团成员');
    expect(workshop).toContain('线下活动');
    expect(workshop).toContain('2027年3月8日');
    expect(workshop).not.toMatch(/class="[^"]*activity-template--robotics/);

    const index = await readPage('robotics/workshop/index.html');
    expect(index).toContain('机器人固件工作坊');
    expect(index).toContain('面向动手实践的短期课程与训练。');
    expect(index).toContain('按人工精选顺序与开始时间排列。');
    expect(index).toContain('2027年3月8日 14:00');
  });

  it('renders tags, online/participants, map links, videos and attachments', async () => {
    const entry = await readPage('robotics/activity/open-day/index.html');
    expect(entry).toMatch(/<p class="tags">.*?机器人.*?开放日.*?<\/p>/);
    expect(entry).toContain('时长：2 小时');
    expect(entry).toContain('线下活动');
    expect(entry).toContain('参与：社团成员、开放日访客');
    expect(entry).toContain('查看地图');
    expect(entry).toContain('<h2>视频</h2>');
    expect(entry).toContain('https://example.com/open-day-recap.mp4');
    expect(entry).toContain('活动日程');
    expect(entry).toContain('2027年3月1日 14:00');
    expect(entry).not.toContain('2027-03-01T14:00:00+08:00');
    expect(entry).not.toContain('data:text/plain');

    const attachment = entry.match(/href="(\/_astro\/agenda[^"]*\.txt)"[^>]*download/);
    expect(attachment, 'attachment download link').not.toBeNull();
    const href = attachment![1];
    expect(href).toMatch(/^\/_astro\/agenda\.[A-Za-z0-9_-]+\.txt$/);

    // The attachment must be emitted as a real static file, not a data: URL.
    const distFiles = await allFiles(join(tempRoot, 'dist'));
    expect(
      distFiles.some((file) => basename(file).includes('agenda') && file.endsWith('.txt')),
    ).toBe(true);
    expect(distFiles).toContain(join(tempRoot, 'dist', ...href.slice(1).split('/')));
  });

  it('renders GFM tables and footnotes in entry bodies', async () => {
    const entry = await readPage('robotics/activity/open-day/index.html');
    expect(entry).toContain('<table>');
    expect(entry).toContain('列A');
    expect(entry).toContain('列B');
    expect(entry).toContain('脚注正文');
  });

  it('renders site page summaries, favicon, canonical and og:image', async () => {
    const home = await readPage('index.html');
    expect(home).toContain('<title>首页 · 社团展示站</title>');
    expect(home).toContain('<meta name="description" content="社团展示站首页">');
    expect(home).toContain('<link rel="canonical" href="https://example.com/">');
    expect(home).toContain('<link rel="icon" href="/_astro/icon.');
    expect(home).toContain('property="og:image"');
    expect(home).toContain('https://example.com/_astro/icon.');
    expect(home).not.toContain('这段示例正文不应该出现在真实站点中');

    const about = await readPage('about/index.html');
    expect(about).toContain('<title>关于 · 社团展示站</title>');
    expect(about).toContain('<meta name="description" content="关于社团展示站">');
  });

  it('keeps SEO titles distinct for club, type-list and entry pages', async () => {
    expect(await readPage('robotics/index.html')).toContain(
      '<title>机器人社 · 社团展示站</title>',
    );
    expect(await readPage('robotics/about/index.html')).toContain(
      '<title>关于 机器人社 · 社团展示站</title>',
    );
    expect(await readPage('robotics/activity/index.html')).toContain(
      '<title>机器人社活动 · 社团展示站</title>',
    );
    expect(await readPage('robotics/activity/open-day/index.html')).toContain(
      '<title>机器人开放日 · 社团展示站</title>',
    );

    const activityList = await readPage('robotics/activity/index.html');
    expect(activityList).toContain('<meta name="description" content="社团举办的公开活动与分享。">');
    expect(activityList).toContain('按人工精选顺序与时间排列。');
  });

  it('omits nav items that point at empty type lists', async () => {
    const photoWalk = await readPage('photography/activity/photo-walk/index.html');
    expect(photoWalk).not.toContain('href="/photography/workshop"');
    expect(photoWalk).not.toContain('>工作坊</a>');
    expect(photoWalk).toContain('href="/photography"');
    expect(photoWalk).toContain('href="/photography/activity"');
    expect(photoWalk).toContain('href="/photography/gallery"');
    expect(photoWalk).toContain('href="/photography/about"');

    for (const page of [
      'robotics/activity/open-day/index.html',
      'robotics/gallery/robot-gallery/index.html',
      'robotics/about/index.html',
    ]) {
      const html = await readPage(page);
      expect(html).toContain('href="/robotics/activity"');
      expect(html).toContain('href="/robotics/gallery"');
      expect(html).toContain('href="/robotics/about"');
    }

    // A site nav item naming an empty club type-list is omitted as well.
    const home = await readPage('index.html');
    expect(home).not.toContain('href="/photography/workshop"');
    expect(home).not.toContain('>摄影社工作坊</a>');
    expect(home).toContain('href="/about"');

    const files = await htmlFiles(join(tempRoot, 'dist'));
    expect(files.some((file) => file.includes('/photography/workshop/'))).toBe(false);
  });

  it('emits sitemap and robots from the SiteModel routes', async () => {
    const sitemap = await readFile(join(tempRoot, 'dist/sitemap.xml'), 'utf8');
    expect(sitemap).toContain('https://example.com/robotics/workshop/firmware-lab');
    expect(sitemap).toContain('https://example.com/robotics/activity/about');
    expect(sitemap).not.toContain('example-activity');

    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locs).toHaveLength(17);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).toContain('https://example.com/');
    expect(locs).toContain('https://example.com/about');

    // Every generated application page (except the test-only probe) must be
    // listed with the same base-relative path; canonical links use the same
    // no-trailing-slash form while the base root keeps `/`.
    const origin = 'https://example.com';
    const sitemapPaths = locs.map((loc) => {
      expect(loc.startsWith(origin)).toBe(true);
      return loc.slice(origin.length);
    });
    const distRoot = join(tempRoot, 'dist');
    const pagePaths = (await htmlFiles(distRoot))
      .filter((file) => !file.includes('debug-content'))
      .map((file) => {
        const relative = file.slice(distRoot.length + 1).split('\\').join('/');
        return relative === 'index.html' ? '/' : `/${relative.replace(/\/index\.html$/, '')}`;
      });
    expect(new Set(pagePaths).size).toBe(pagePaths.length);
    expect([...sitemapPaths].sort()).toEqual([...pagePaths].sort());

    const openDay = await readPage('robotics/activity/open-day/index.html');
    expect(openDay).toContain(
      '<link rel="canonical" href="https://example.com/robotics/activity/open-day">',
    );

    const robots = await readFile(join(tempRoot, 'dist/robots.txt'), 'utf8');
    expect(robots).toContain('Sitemap: https://example.com/sitemap.xml');
  });

  it('keeps underscore-prefixed assets, examples and ignored content out of dist', async () => {
    const files = await allFiles(join(tempRoot, 'dist'));
    expect(files.filter((file) => file.includes('_secret') || file.includes('leak'))).toEqual([]);
    expect(files.some((file) => file.includes('_archive') || file.includes('_drafts'))).toBe(false);
    expect(files.some((file) => file.includes('example-activity'))).toBe(false);
  });
});
