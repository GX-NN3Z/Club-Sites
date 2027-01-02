import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installClubFixtures } from './helpers/club-fixtures';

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
  // The production `src/clubs/` tree is intentionally empty; demo clubs live
  // under `tests/fixtures/site/clubs` and are overlaid for this build only.
  await installClubFixtures(tempRoot);
  for (const file of ['tsconfig.json', 'package.json']) {
    await cp(join(repoRoot, file), join(tempRoot, file));
  }
  const config = await readFile(join(repoRoot, 'astro.config.ts'), 'utf8');
  await writeFile(
    join(tempRoot, 'astro.config.ts'),
    config.replace(
      'site: resolveSiteUrl(),',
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
  const openDayPath = join(tempRoot, 'src/clubs/robotics/content/entries/activities/open-day.mdx');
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
  // Also exercise a local image as an attachment: it has no `?url` entry, so
  // the resolver must fall back to the image metadata URL.
  const openDayWithFixtures = replaceOnce(
    replaceOnce(
      openDayContent,
      '  src: cover.png\n  alt: 机器人开放日海报\nimages:',
      '  src: COVER2.PNG\n  alt: 机器人开放日海报\nimages:',
    ),
    'attachments:\n  - src: agenda.txt\n    label: 活动日程\n',
    'attachments:\n  - src: agenda.txt\n    label: 活动日程\n  - src: cover.png\n    label: 封面原图\n',
  );
  await writeFile(openDayPath, `${openDayWithFixtures}${gfmBlock}`, 'utf8');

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
  await mkdir(join(tempRoot, 'src/clubs/robotics/content/assets/entries/_secret'), {
    recursive: true,
  });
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
    // Vitest exposes DEV/PROD/SSR on `process.env`; a clean production build
    // must not inherit them or `import.meta.env.DEV` stays true.
    delete env.DEV;
    delete env.PROD;
    delete env.SSR;
    delete env.MODE;
    delete env.SITE_URL;
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, 'node_modules/astro/bin/astro.mjs'), 'build'],
      {
        cwd: tempRoot,
        env,
        encoding: 'utf8',
        timeout: 120_000,
      },
    );
    if (result.error) throw result.error;
    buildOutput = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    if (result.status !== 0) {
      throw new Error(`astro build exited with status ${result.status}\n${buildOutput}`);
    }
  } catch (error) {
    throw new Error(`astro build failed\n${(error as Error).message}`);
  }
}, 120_000);

afterAll(async () => {
  if (tempRoot) await rm(tempRoot, { recursive: true, force: true });
});

async function readPage(relative: string): Promise<string> {
  return readFile(join(tempRoot, 'dist', relative), 'utf8');
}

describe('vertical slice build', () => {
  // 18 = 17 pages from the repository content + 1 `activities/about.mdx`
  // fixture entry. The test-only debug-content probe is excluded, and the
  // separate 404.html is not an index.html page.
  it('builds 18 application pages (17 repository pages + 1 about fixture entry) plus the probe', async () => {
    const files = await htmlFiles(join(tempRoot, 'dist'));
    const appPages = files.filter((file) => !file.includes('debug-content'));
    expect(appPages).toHaveLength(18);
    expect(files.some((file) => file.includes('debug-content'))).toBe(true);
    expect(buildOutput).toContain('Complete!');
  });

  it('persists loader-injected club/type and site-page kind/page', async () => {
    const html = await readPage('debug-content/index.html');
    const data = html.replace(/&quot;/g, '"');
    expect(data).toContain('"club":"robotics"');
    expect(data).toContain('"type":"activity"');
    expect(data).toContain('"kind":"site-page"');
    expect(data).toContain('"kind":"club-page"');
    expect(data).toContain('"page":"index"');
    expect(data).toContain('"page":"clubs"');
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
    const hook =
      /\sdata-(?:badge|external|gallery|timeline|tabs|code-block|cta|layout|table|field|template|template-override)=/;
    const pages = (await allFiles(join(tempRoot, 'dist'))).filter((file) => file.endsWith('.html'));
    expect(pages.some((file) => basename(file) === '404.html')).toBe(true);
    for (const file of pages) {
      const html = await readFile(file, 'utf8');
      expect(html, file).not.toMatch(hook);
    }
  });

  it('renders local images through the optimized pipeline and external images as plain img', async () => {
    const gallery = await readPage('robotics/gallery/robot-gallery/index.html');
    expect(gallery).toMatch(/\/_astro\/local\.[A-Za-z0-9_-]+\.webp/);
    expect(gallery).toMatch(
      /<img[^>]*src="https:\/\/picsum\.photos\/seed\/robot-gallery\/640\/360"/,
    );
    expect(gallery).not.toContain('data-external=');
    // The gallery links to full-size images and ships a JS-enhanced lightbox
    // dialog that falls back to plain links without JavaScript.
    expect(gallery).toContain('class="gallery"');
    expect(gallery).toContain('class="gallery__link"');
    expect(gallery).toContain('target="_blank"');
    expect(gallery).toContain('class="gallery__dialog"');
    expect(gallery).toContain('aria-label="图片预览"');

    // The uppercase COVER2.PNG is referenced by the fixture. Vite may dedupe
    // its emitted filename with an identical asset, but the build only
    // succeeds if its image metadata was indexed and optimized.
    const openDay = await readPage('robotics/activity/open-day/index.html');
    expect(openDay).toMatch(/\/_astro\/[^"\s]+\.webp/);

    const photoWalk = await readPage('photography/activity/photo-walk/index.html');
    expect(photoWalk).toMatch(/\/_astro\/cover\.[A-Za-z0-9_-]+\.webp/);
    expect(photoWalk).toMatch(
      /<img[^>]*src="https:\/\/picsum\.photos\/seed\/photo-body\/640\/360"/,
    );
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
    expect(about).toContain('关于南宁三中社团站');
    expect(about).toContain('<title>关于 · 南宁三中社团站</title>');
    expect(about).not.toContain('活动 about 条目');

    const clubAbout = await readPage('robotics/about/index.html');
    expect(clubAbout).toContain('关于 机器人社');
    expect(clubAbout).not.toContain('活动 about 条目');
  });

  it('renders club about content for rich MDX and plain Markdown pages', async () => {
    const robotics = await readPage('robotics/about/index.html');
    expect(robotics).toContain('<h2>关于 机器人社</h2>');
    expect(robotics).toMatch(/<h2[^>]*>我们做什么<\/h2>/);
    expect(robotics).toContain('我们每周聚在一起搭机器人');
    expect(robotics).toMatch(/class="[^"]*\bbadge-robotics\b[^"]*"/);
    expect(robotics).toMatch(/\/_astro\/default-cover[^"\s]*\.webp/);
    expect(robotics).toContain('href="/robotics/activity/open-day"');
    expect(robotics).toContain('成员');
    expect(robotics).toContain('爱丽丝');
    expect(robotics).toContain('关联链接');
    expect(robotics).toContain('https://example.com/robotics');
    expect(robotics).not.toContain('示例正文');
    expect(robotics).not.toContain('示例社团 about');

    const photography = await readPage('photography/about/index.html');
    expect(photography).toContain('<h2>关于 摄影社</h2>');
    expect(photography).toMatch(/<h2[^>]*>我们拍什么<\/h2>/);
    expect(photography).toContain('我们带着相机走进校园和城市');
    expect(photography).not.toMatch(/class="[^"]*\bbadge-robotics\b[^"]*"/);
    expect(photography).not.toMatch(/class="[^"]*\bbadge\b[^"]*"/);
    expect(photography).not.toMatch(/\/_astro\/default-cover/);
    expect(photography).not.toContain('href="/photography/gallery/photo-gallery"');
    expect(photography).toContain('卡罗尔');
    expect(photography).toContain('作品集');
    expect(photography).not.toContain('示例正文');

    const files = await htmlFiles(join(tempRoot, 'dist'));
    expect(files.some((file) => file.includes('example'))).toBe(false);
  });

  it('builds the workshop type as a creative-work portfolio', async () => {
    const workshop = await readPage('robotics/workshop/firmware-lab/index.html');
    expect(workshop).toContain('固件实验室明信片');
    expect(workshop).toContain('把固件课上画的状态机重新画成一套明信片与贴纸。');
    expect(workshop).toContain('作者');
    expect(workshop).toContain('爱丽丝');
    expect(workshop).toContain('鲍勃');
    expect(workshop).toContain('文创');
    expect(workshop).toContain('明信片');
    expect(workshop).not.toMatch(/class="[^"]*activity-template--robotics/);
    // A creative work is not an event: no date, duration, location or hosts.
    expect(workshop).not.toContain('时长：');
    expect(workshop).not.toContain('线下活动');
    expect(workshop).not.toContain('2027年3月8日');
    expect(workshop).not.toContain('参与：');
    expect(workshop).not.toContain('主办：');

    const index = await readPage('robotics/workshop/index.html');
    expect(index).toContain('固件实验室明信片');
    expect(index).toContain('社团创作与制作的文化创意作品。');
    expect(index).toContain('按人工精选顺序排列。');
    expect(index).not.toContain('2027年3月8日');
  });

  it('renders tags, online/participants, map links, videos and attachments', async () => {
    const entry = await readPage('robotics/activity/open-day/index.html');
    expect(entry).toContain('作者');
    expect(entry).toContain('爱丽丝');
    expect(entry).toContain('鲍勃');
    expect(entry).toMatch(/<p class="tags">.*?机器人.*?开放日.*?<\/p>/);
    expect(entry).toContain('时长：2 小时');
    expect(entry).toContain('线下活动');
    expect(entry).toContain('参与：社团成员、开放日访客');
    expect(entry).toContain('查看地图');
    expect(entry).toContain('<h2>视频</h2>');
    expect(entry).toContain('https://example.com/open-day-recap.mp4');
    expect(entry).toContain('活动日程');
    expect(entry).toContain('2027年3月1日 14:00');
    expect(entry).toContain('<time datetime="14:00">14:00</time>');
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

    // A local image used as an attachment resolves through image metadata.
    expect(entry).toContain('封面原图');
    const imageAttachment = entry.match(
      /href="(\/_astro\/cover\.[A-Za-z0-9_-]+\.png)"[^>]*download/,
    );
    expect(imageAttachment, 'image attachment download link').not.toBeNull();
    const imageHref = imageAttachment![1];
    expect(imageHref).toMatch(/^\/_astro\/cover\.[A-Za-z0-9_-]+\.png$/);
    expect(distFiles).toContain(join(tempRoot, 'dist', ...imageHref.slice(1).split('/')));
  });

  it('falls back to hosts as 主持 when an activity has no authors', async () => {
    const photoWalk = await readPage('photography/activity/photo-walk/index.html');
    expect(photoWalk).toContain('主持');
    expect(photoWalk).toContain('卡罗尔');
    expect(photoWalk).not.toContain('作者');
  });

  it('renders a TOC on activity details that links to the MDX headings', async () => {
    const openDay = await readPage('robotics/activity/open-day/index.html');
    const tocMatch = openDay.match(/<nav[^>]*id="toc"[^>]*>/);
    expect(tocMatch, 'TOC nav').not.toBeNull();
    expect(tocMatch![0]).toContain('class="toc"');
    expect(tocMatch![0]).toContain('aria-label="本页目录"');
    expect(openDay).toContain('href="#活动介绍"');
    expect(openDay).toContain('href="#活动安排"');
    expect(openDay).toContain('<h2 id="活动介绍">活动介绍</h2>');
    expect(openDay).toContain('<h2 id="活动安排">活动安排</h2>');

    const photoWalk = await readPage('photography/activity/photo-walk/index.html');
    expect(photoWalk).toContain('id="toc"');
    expect(photoWalk).toContain('aria-label="本页目录"');
    expect(photoWalk).toContain('href="#活动介绍"');

    // Galleries are YAML-only with no body headings, so no TOC is emitted.
    const gallery = await readPage('robotics/gallery/robot-gallery/index.html');
    expect(gallery).not.toContain('id="toc"');
  });

  it('shows authors on activity and creative-work lists and falls back to the club name', async () => {
    const activities = await readPage('robotics/activity/index.html');
    expect(activities).toContain('作者：');
    expect(activities).toContain('爱丽丝、鲍勃');
    expect(activities).toContain('2027年3月1日 14:00');

    const workshops = await readPage('robotics/workshop/index.html');
    expect(workshops).toContain('作者：');
    expect(workshops).toContain('爱丽丝、鲍勃');
    expect(workshops).toContain('按人工精选顺序排列。');

    // photo-walk only declares hosts; list summaries know authors only, so the
    // club name is the fallback and no 作者 label is shown.
    const photoActivities = await readPage('photography/activity/index.html');
    expect(photoActivities).not.toContain('作者：');
    expect(photoActivities).toContain('摄影社');
  });

  it('renders the site index with clubs, upcoming activities and the type directory', async () => {
    const home = await readPage('index.html');
    expect(home).toContain('机器人社');
    expect(home).toContain('摄影社');
    expect(home).toContain('href="/robotics"');
    expect(home).toContain('href="/photography"');
    expect(home).toContain('接下来');
    expect(home).toContain('href="/robotics/activity/open-day"');
    expect(home).toContain('href="/photography/activity/photo-walk"');
    expect(home).toContain('作者：爱丽丝、鲍勃');
    // Creative works are not events and stay out of the upcoming/recent lists.
    expect(home).not.toContain('固件实验室明信片');
    expect(home).toContain('按类型找社团');
    expect(home).toContain('href="/robotics/workshop"');
    expect(home).toContain('href="/photography/gallery"');
    // photography has no workshop entries, so its type-list link is omitted.
    expect(home).not.toContain('href="/photography/workshop"');
    expect(home).toContain('href="/clubs"');
    expect(home).toContain('全部社团');
  });

  it('renders the site clubs list with the shared ClubCard', async () => {
    const html = await readPage('clubs/index.html');
    expect(html).toContain('<title>社团 · 南宁三中社团站</title>');
    expect(html).toContain(
      '<meta name="description" content="看看南宁三中的社团都在做什么，挑一个感兴趣的进去。">',
    );
    expect(html).toMatch(/<h1[^>]*>社团<\/h1>/);
    expect(html).toContain('aria-label="全部社团"');
    expect(html).toContain('club-card');
    expect(html).toContain('href="/robotics"');
    expect(html).toContain('href="/photography"');
    expect(html).toContain('机器人社');
    expect(html).toContain('摄影社');
    // robotics has a shared logo; photography falls back to a monogram.
    expect(html).toContain('club-card__monogram');
    expect(html).toContain('club-card__mark');
    // Published entry counts become read-only data chips; drafts are excluded.
    expect(html).toContain('club-card__chip');
    expect(html).toContain('活动 2');
    expect(html).toContain('文创 1');
    expect(html).toContain('图库 1');
    expect(html).toContain('活动 1');
    // Each card has a real link to the club; the card itself is not a link.
    expect(html).toContain('club-card__action');
    expect(html).toContain('进入社团');
    expect(html).toContain('aria-label="进入社团：机器人社"');
    expect(html).toContain('aria-label="进入社团：摄影社"');
    // The optional MDX body is absent from the real page, so no prose wrapper
    // should introduce an empty intro block before the list.
    expect(html).not.toContain('class="prose"');
    expect(html).not.toContain('社团正在陆续入驻');
  });

  it('renders the club home with featured, latest and type sections', async () => {
    const html = await readPage('robotics/index.html');
    expect(html).toContain('<h1>机器人社</h1>');
    expect(html).toContain('精选');
    expect(html).toContain('最新');
    expect(html).toContain('内容分类');
    expect(html).toContain('href="/robotics/activity"');
    expect(html).toContain('href="/robotics/workshop"');
    expect(html).toContain('href="/robotics/gallery"');
    expect(html).toContain('机器人开放日');
    expect(html).toContain('固件实验室明信片');
    expect(html).toContain('机器人活动图集');
    expect(html).toContain('作者：爱丽丝、鲍勃');
  });

  it('renders gallery list pages and falls back to the club name for bylines', async () => {
    const roboticsGallery = await readPage('robotics/gallery/index.html');
    expect(roboticsGallery).toContain('<h1>图库</h1>');
    expect(roboticsGallery).toContain('全部图库');
    expect(roboticsGallery).toContain('按人工精选顺序排列。');
    expect(roboticsGallery).toContain('href="/robotics/gallery/robot-gallery"');
    expect(roboticsGallery).toContain('机器人活动图集');
    // Galleries have no authors, so the summary byline falls back to the club.
    expect(roboticsGallery).toMatch(/class="entry-byline"[^>]*>机器人社<\/p>/);

    const photographyGallery = await readPage('photography/gallery/index.html');
    expect(photographyGallery).toContain('href="/photography/gallery/photo-gallery"');
    expect(photographyGallery).toContain('城市摄影图集');
  });

  it('renders GFM tables and footnotes in entry bodies', async () => {
    const entry = await readPage('robotics/activity/open-day/index.html');
    expect(entry).toContain('<table');
    expect(entry).toContain('列A');
    expect(entry).toContain('列B');
    expect(entry).toContain('data-footnotes="true"');
    expect(entry).toContain('data-footnote-backref');
    expect(entry).toContain('脚注正文');
  });

  it('renders site page summaries, favicon, canonical and raster og:image', async () => {
    const home = await readPage('index.html');
    expect(home).toContain('<title>首页 · 南宁三中社团站</title>');
    expect(home).toContain(
      '<meta name="description" content="南宁三中社团站首页：浏览各社团的活动、文创与图库。">',
    );
    expect(home).toContain('<link rel="canonical" href="https://example.com/">');
    expect(home).toContain('<link rel="icon" href="/_astro/icon.');
    expect(home).toMatch(
      /<meta property="og:image" content="https:\/\/example\.com\/_astro\/og\.[A-Za-z0-9_-]+\.png">/,
    );
    expect(home).not.toContain('property="og:image" content="https://example.com/_astro/icon.');
    expect(home).not.toContain('这段示例正文不应该出现在真实站点中');

    const about = await readPage('about/index.html');
    expect(about).toContain('<title>关于 · 南宁三中社团站</title>');
    expect(about).toContain(
      '<meta name="description" content="关于南宁三中社团站：站点收录的内容、维护方式与参与投稿的步骤。">',
    );
  });

  it('emits a noindex 404 page without a canonical link and keeps it out of the sitemap', async () => {
    const distRoot = join(tempRoot, 'dist');
    const files = await allFiles(distRoot);
    expect(files.some((file) => basename(file) === '404.html')).toBe(true);

    const html = await readFile(join(distRoot, '404.html'), 'utf8');
    expect(html).toMatch(/<h1[^>]*>这一页没被收进册子<\/h1>/);
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toContain('rel="canonical"');
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>\s*返回首页\s*<\/a>/);
    // With clubs present the 404 page also offers the club directory.
    expect(html).toContain('aria-label="社团目录"');
    expect(html).toContain('href="/robotics"');
    expect(html).toContain('href="/clubs"');
    expect(html).toContain('全部社团');

    const sitemap = await readFile(join(distRoot, 'sitemap.xml'), 'utf8');
    expect(sitemap).not.toContain('/404');
  });

  it('gives every page exactly one h1 and never skips heading levels', async () => {
    const distRoot = join(tempRoot, 'dist');
    const pages = (await allFiles(distRoot)).filter(
      (file) => file.endsWith('.html') && !file.includes('debug-content'),
    );
    // 18 application index pages + the standalone 404.html.
    expect(pages).toHaveLength(19);

    for (const file of pages) {
      const html = await readFile(file, 'utf8');
      const levels = [...html.matchAll(/<h([1-6])\b/g)].map((match) => Number(match[1]));
      expect(
        levels.filter((level) => level === 1),
        file,
      ).toHaveLength(1);
      expect(levels[0], file).toBe(1);
      let previous = levels[0];
      for (const level of levels.slice(1)) {
        expect(level, `${file}: h${previous} → h${level}`).toBeLessThanOrEqual(previous + 1);
        previous = level;
      }
    }
  });

  it('gives the 18 application pages unique meta descriptions', async () => {
    const distRoot = join(tempRoot, 'dist');
    const pages = (await htmlFiles(distRoot)).filter((file) => !file.includes('debug-content'));
    expect(pages).toHaveLength(18);

    const descriptions = await Promise.all(
      pages.map(async (file) => {
        const html = await readFile(file, 'utf8');
        const match = html.match(/<meta name="description" content="([^"]*)">/);
        expect(match, file).not.toBeNull();
        return match![1];
      }),
    );
    expect(new Set(descriptions).size).toBe(18);

    const roboticsActivity = await readPage('robotics/activity/index.html');
    expect(roboticsActivity).toContain(
      '<meta name="description" content="机器人社：社团举办的公开活动与分享。">',
    );
    const roboticsAbout = await readPage('robotics/about/index.html');
    expect(roboticsAbout).toContain(
      '<meta name="description" content="机器人社的社团介绍：我们一起做机器人、写代码，也把作品带进社区。">',
    );
    const photographyAbout = await readPage('photography/about/index.html');
    expect(photographyAbout).toContain(
      '<meta name="description" content="摄影社的社团介绍：用镜头记录校园与城市，也分享每一次按下快门的原因。">',
    );
  });

  it('keeps SEO titles distinct for club, type-list and entry pages', async () => {
    expect(await readPage('robotics/index.html')).toContain(
      '<title>机器人社 · 南宁三中社团站</title>',
    );
    expect(await readPage('robotics/about/index.html')).toContain(
      '<title>关于机器人社 · 南宁三中社团站</title>',
    );
    expect(await readPage('photography/about/index.html')).toContain(
      '<title>关于摄影社 · 南宁三中社团站</title>',
    );
    expect(await readPage('robotics/activity/index.html')).toContain(
      '<title>机器人社活动 · 南宁三中社团站</title>',
    );
    expect(await readPage('robotics/activity/open-day/index.html')).toContain(
      '<title>机器人开放日 · 南宁三中社团站</title>',
    );

    const activityList = await readPage('robotics/activity/index.html');
    expect(activityList).toContain(
      '<meta name="description" content="机器人社：社团举办的公开活动与分享。">',
    );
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
    expect(locs).toHaveLength(18);
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs).toContain('https://example.com/');
    expect(locs).toContain('https://example.com/about');
    expect(locs).toContain('https://example.com/clubs');

    // Every generated application page (except the test-only probe) must be
    // listed with the same base-relative path; canonical links use the same
    // no-trailing-slash form while the base root keeps `/`.
    const origin = 'https://example.com';
    const sitemapPaths = locs.map((loc) => {
      const url = new URL(loc);
      expect(url.origin).toBe(origin);
      return `${url.pathname}${url.search}${url.hash}`;
    });
    const distRoot = join(tempRoot, 'dist');
    const pagePaths = (await htmlFiles(distRoot))
      .filter((file) => !file.includes('debug-content'))
      .map((file) => {
        const relative = file
          .slice(distRoot.length + 1)
          .split('\\')
          .join('/');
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

  it('preloads rendered font subsets instead of fontsource chunks', async () => {
    const distRoot = join(tempRoot, 'dist');
    const generatedFonts = (await allFiles(join(distRoot, 'generated/fonts')))
      .map((file) => basename(file))
      .sort();
    expect(generatedFonts.length).toBeGreaterThan(0);
    expect(generatedFonts.every((file) => file.endsWith('.woff2'))).toBe(true);

    let fontPages = 0;
    for (const file of (await allFiles(distRoot)).filter((item) => item.endsWith('.html'))) {
      const html = await readFile(file, 'utf8');
      // `debug-content.astro` is a bare test probe without BaseLayout/head.
      if (!html.includes('</head>')) continue;
      const preloads = [
        ...html.matchAll(
          /<link rel="preload" href="\/generated\/fonts\/([^"]+)" as="font" type="font\/woff2" crossorigin>/g,
        ),
      ]
        .map((match) => match[1])
        .sort();
      expect(preloads, file).toEqual(generatedFonts);
      expect(html).not.toContain('<!--club-site-fonts-->');
      expect(html).not.toContain('chinese-simplified-');
      fontPages += 1;
    }
    expect(fontPages).toBeGreaterThan(0);

    const home = await readFile(join(distRoot, 'index.html'), 'utf8');
    const inlineCss = [...home.matchAll(/<style>([\s\S]*?)<\/style>/g)]
      .map((match) => match[1])
      .join('\n');
    expect(inlineCss).toContain("font-family: 'ZCOOL QingKe HuangYou'");
    expect(inlineCss).toContain("font-family: 'Noto Sans SC'");
    expect(inlineCss).toContain('font-display: swap');
    expect(inlineCss).toContain('unicode-range:');
    expect(inlineCss).not.toContain('chinese-simplified-');

    const referenced = new Set(
      [...inlineCss.matchAll(/url\('\/generated\/fonts\/([^']+)'\)/g)].map((match) => match[1]),
    );
    expect([...referenced].sort()).toEqual(generatedFonts);

    const emittedFonts = (await allFiles(distRoot)).filter((file) => file.endsWith('.woff2'));
    expect(
      emittedFonts.every((file) =>
        file.startsWith(`${join(distRoot, 'generated', 'fonts')}${sep}`),
      ),
    ).toBe(true);
    expect(emittedFonts.some((file) => file.includes('chinese-simplified'))).toBe(false);
  });

  it('references every emitted _astro asset from at least one HTML page or stylesheet', async () => {
    const distRoot = join(tempRoot, 'dist');
    const files = await allFiles(distRoot);
    const htmlPages = await Promise.all(
      files
        .filter((file) => file.endsWith('.html'))
        .map(async (file) => ({ file, html: await readFile(file, 'utf8') })),
    );

    const referenced = new Set<string>();
    for (const { html } of htmlPages) {
      for (const match of html.matchAll(/\/_astro\/([A-Za-z0-9_.-]+)/g)) {
        referenced.add(match[1]);
      }
    }
    // Stylesheets can reference shared assets too (for example images).
    for (const file of files.filter((item) => item.endsWith('.css'))) {
      const css = await readFile(file, 'utf8');
      for (const match of css.matchAll(/\/_astro\/([A-Za-z0-9_.-]+)/g)) {
        referenced.add(match[1]);
      }
    }

    const astroRoot = `${join(distRoot, '_astro')}${sep}`;
    const astroFiles = files
      .filter((file) => file.startsWith(astroRoot))
      .map((file) => basename(file));
    expect(astroFiles.length).toBeGreaterThan(0);
    expect(astroFiles.filter((file) => !referenced.has(file))).toEqual([]);
    expect([...referenced].filter((file) => !astroFiles.includes(file))).toEqual([]);
  });

  it('does not emit shared-asset warnings for the fixture content', () => {
    expect(buildOutput).not.toContain('SHARED_UNUSED');
    expect(buildOutput).not.toContain('SHARED_SINGLE_REF');
  });

  it('keeps the repository fixtures that the negative assertions rely on', async () => {
    for (const relative of [
      'src/site/content/_drafts/wip.mdx',
      'src/site/content/_examples/pages/index.mdx',
      'tests/fixtures/site/clubs/robotics/content/_archive/old.mdx',
      'src/site/content/assets/shared/site-cover.png',
      'tests/fixtures/site/clubs/robotics/content/pages/about.mdx',
      'tests/fixtures/site/clubs/photography/content/pages/about.md',
      'tests/fixtures/site/clubs/robotics/content/_examples/pages/about.mdx',
    ]) {
      expect(existsSync(join(repoRoot, relative)), relative).toBe(true);
    }
    expect(
      existsSync(join(repoRoot, 'tests/fixtures/site/clubs/photography/content/pages/about.mdx')),
    ).toBe(false);
    // Demo clubs are not part of the site tree: builds only see them after the
    // test helper overlays the fixtures.
    expect(existsSync(join(repoRoot, 'src/clubs'))).toBe(false);

    const example = await readFile(
      join(repoRoot, 'src/site/content/_examples/pages/index.mdx'),
      'utf8',
    );
    expect(example).toContain('这段示例正文不应该出现在真实站点中');
    expect(await readFile(join(repoRoot, 'src/site/content/_drafts/wip.mdx'), 'utf8')).toContain(
      'title: [未闭合的 YAML',
    );
    expect(
      await readFile(
        join(repoRoot, 'tests/fixtures/site/clubs/robotics/content/_archive/old.mdx'),
        'utf8',
      ),
    ).toContain('title: [未闭合的 YAML');
    const cover = await readFile(join(repoRoot, 'src/site/content/assets/shared/site-cover.png'));
    expect(cover.length).toBeGreaterThan(0);
    const exampleAbout = await readFile(
      join(repoRoot, 'tests/fixtures/site/clubs/robotics/content/_examples/pages/about.mdx'),
      'utf8',
    );
    expect(exampleAbout).toContain('title: 示例社团 about');
    expect(exampleAbout).toContain('src="club:default-cover.png"');
    expect(exampleAbout).not.toContain('src="default-cover.png"');
    const photographyAbout = await readFile(
      join(repoRoot, 'tests/fixtures/site/clubs/photography/content/pages/about.md'),
      'utf8',
    );
    expect(photographyAbout).toContain('关于摄影社');
    expect(photographyAbout).toContain('## 我们拍什么');
    expect(photographyAbout).not.toContain('<Badge');
    expect(photographyAbout).not.toContain('<Image');
    expect(photographyAbout).not.toContain('<Link');
  });
});
