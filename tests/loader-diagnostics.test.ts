import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { installClubFixtures } from './helpers/club-fixtures';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const tempRoots: string[] = [];

const VALID_INDEX_PAGE = `---
title: 首页
summary: 社团展示站首页
---
欢迎来到社团展示站。
`;

const VALID_ABOUT_PAGE = `---
title: 关于
summary: 关于社团展示站
---
这个站点由仓库里的内容与资源生成。
`;

/**
 * Copy the repository's `src/` into a throwaway root, make the site pages
 * valid for this test (independent of content fixtures), apply a mutation and
 * run a real `astro sync` so the loader's error path is exercised end-to-end.
 */
async function runLoader(
  mutate: (root: string) => Promise<void>,
): Promise<{ status: number | null; output: string }> {
  const tempRoot = await mkdtemp(join(tmpdir(), 'club-site-loader-diag-'));
  tempRoots.push(tempRoot);
  await cp(join(repoRoot, 'src'), join(tempRoot, 'src'), { recursive: true });
  // Demo clubs are test fixtures now; install them so loader diagnostics
  // exercise the real club content tree.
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
  await writeFile(join(tempRoot, 'src/site/content/pages/index.mdx'), VALID_INDEX_PAGE, 'utf8');
  await writeFile(join(tempRoot, 'src/site/content/pages/about.mdx'), VALID_ABOUT_PAGE, 'utf8');
  await mutate(tempRoot);

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    ASTRO_TELEMETRY_DISABLED: '1',
  };
  delete env.BASE_URL;
  delete env.MODE;
  delete env.SITE_URL;
  const result = spawnSync(
    process.execPath,
    [join(repoRoot, 'node_modules/astro/bin/astro.mjs'), 'sync'],
    { cwd: tempRoot, env, encoding: 'utf8', timeout: 120_000 },
  );
  return {
    status: result.status,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  };
}

async function addFrontmatterLine(root: string, relative: string, line: string): Promise<void> {
  const file = join(root, relative);
  const text = await readFile(file, 'utf8');
  await writeFile(file, text.replace(/^---\n/, `---\n${line}\n`), 'utf8');
}

/** Replace any existing club about file with the requested fixture content. */
async function writeClubAbout(root: string, content: string): Promise<void> {
  const clubPages = join(root, 'src/clubs/robotics/content/pages');
  await mkdir(clubPages, { recursive: true });
  await rm(join(clubPages, 'about.md'), { force: true });
  await rm(join(clubPages, 'about.mdx'), { force: true });
  await writeFile(join(clubPages, 'about.mdx'), content, 'utf8');
}

afterAll(async () => {
  for (const root of tempRoots) {
    await rm(root, { recursive: true, force: true });
  }
});

describe('loader diagnostics', () => {
  it('reports an entry that declares kind: site-page through the preflight', async () => {
    const { status, output } = await runLoader(async (root) => {
      await addFrontmatterLine(
        root,
        'src/clubs/robotics/content/entries/activities/open-day.mdx',
        'kind: site-page',
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('ENTRY_FORBIDDEN_FIELD');
    expect(output).toContain('open-day.mdx');
    expect(output).toContain('[kind]');
    // The old path produced Astro's generic schema error first.
    expect(output).not.toContain('InvalidContentEntryDataError');
    expect(output).not.toContain('Unrecognized key');
  }, 120_000);

  it('reports a missing entry title as a SCHEMA diagnostic with file and field', async () => {
    const { status, output } = await runLoader(async (root) => {
      const file = join(root, 'src/clubs/robotics/content/entries/activities/open-day.mdx');
      const text = await readFile(file, 'utf8');
      await writeFile(file, text.replace(/^title:.*\n/m, ''), 'utf8');
    });
    expect(status).not.toBe(0);
    expect(output).toContain('SCHEMA');
    expect(output).toContain('open-day.mdx');
    expect(output).toContain('[title]');
    expect(output).not.toContain('InvalidContentEntryDataError');
  }, 120_000);

  it('reports forbidden club/type fields on a site page', async () => {
    const { status, output } = await runLoader(async (root) => {
      await addFrontmatterLine(root, 'src/site/content/pages/index.mdx', 'club: robotics');
    });
    expect(status).not.toBe(0);
    expect(output).toContain('SITE_PAGE_FORBIDDEN_FIELD');
    expect(output).toContain('src/site/content/pages/index.mdx');
    expect(output).toContain('[club]');
  }, 120_000);

  it('reports a site page that overrides kind', async () => {
    const { status, output } = await runLoader(async (root) => {
      await addFrontmatterLine(root, 'src/site/content/pages/index.mdx', 'kind: entry');
    });
    expect(status).not.toBe(0);
    expect(output).toContain('SITE_PAGE_KIND');
    expect(output).toContain('src/site/content/pages/index.mdx');
    expect(output).toContain('[kind]');
  }, 120_000);

  it('still validates _examples content and fails the build', async () => {
    const { status, output } = await runLoader(async (root) => {
      await writeFile(
        join(root, 'src/clubs/robotics/content/_examples/entries/activities/example-activity.mdx'),
        `---
summary: 缺少 title 的示例
startAt: '2027-04-01T10:00:00+08:00'
---
示例正文
`,
        'utf8',
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('SCHEMA');
    expect(output).toContain('example-activity.mdx');
    expect(output).toContain('[title]');
  }, 120_000);

  it('rejects _examples files that resolve to the same content id', async () => {
    const { status, output } = await runLoader(async (root) => {
      const examplesPages = join(root, 'src/site/content/_examples/pages');
      await mkdir(examplesPages, { recursive: true });
      const page = `---
title: 示例首页
summary: 仅校验，不生成路由
---
示例正文
`;
      await writeFile(join(examplesPages, 'index.md'), page, 'utf8');
      await writeFile(join(examplesPages, 'index.mdx'), page, 'utf8');
    });
    expect(status).not.toBe(0);
    expect(output).toContain('重复的内容 id');
    expect(output).toContain('index.md');
    expect(output).toContain('index.mdx');
  }, 120_000);

  it('reports a club about page whose club disagrees with its path', async () => {
    const { status, output } = await runLoader(async (root) => {
      await writeClubAbout(
        root,
        `---
title: 机器人社的故事
summary: 社团介绍
club: photography
---
社团正文
`,
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('CLUB_PAGE_IDENTITY');
    expect(output).toContain('src/clubs/robotics/content/pages/about.mdx');
    expect(output).toContain('[club]');
  }, 120_000);

  it('reports a missing title on an optional club about page as SCHEMA', async () => {
    const { status, output } = await runLoader(async (root) => {
      await writeClubAbout(
        root,
        `---
summary: 缺少 title 的社团 about
---
社团正文
`,
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('SCHEMA');
    expect(output).toContain('src/clubs/robotics/content/pages/about.mdx');
    expect(output).toContain('[title]');
  }, 120_000);

  it('passes non-about club pages through to CONTENT_UNKNOWN', async () => {
    const { status, output } = await runLoader(async (root) => {
      const clubPages = join(root, 'src/clubs/robotics/content/pages');
      await mkdir(clubPages, { recursive: true });
      await writeFile(
        join(clubPages, 'other.mdx'),
        `---
title: 其他社团页
---
社团正文
`,
        'utf8',
      );
      const examplePages = join(root, 'src/clubs/robotics/content/_examples/pages');
      await mkdir(examplePages, { recursive: true });
      await writeFile(
        join(examplePages, 'other.mdx'),
        `---
title: 示例其他社团页
---
示例正文
`,
        'utf8',
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('CONTENT_UNKNOWN');
    expect(output).toContain('src/clubs/robotics/content/pages/other.mdx');
    expect(output).toContain('src/clubs/robotics/content/_examples/pages/other.mdx');
  }, 120_000);

  it('reports a forbidden type field on a club about page', async () => {
    const { status, output } = await runLoader(async (root) => {
      await writeClubAbout(
        root,
        `---
title: 机器人社的故事
type: activity
---
社团正文
`,
      );
    });
    expect(status).not.toBe(0);
    expect(output).toContain('CLUB_PAGE_FORBIDDEN_FIELD');
    expect(output).toContain('src/clubs/robotics/content/pages/about.mdx');
    expect(output).toContain('[type]');
  }, 120_000);
});
