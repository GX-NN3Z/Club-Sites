import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installClubFixtures } from './helpers/club-fixtures';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
let tempRoot = '';
let failure = '';
let exitStatus: number | null = null;

beforeAll(async () => {
  tempRoot = await mkdtemp(join(tmpdir(), 'club-site-duplicate-'));
  await cp(join(repoRoot, 'src'), join(tempRoot, 'src'), { recursive: true });
  // Demo clubs are test fixtures now; install them so the duplicate id check
  // still collides with a real `open-day.mdx` entry.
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
  await writeFile(
    join(tempRoot, 'src/clubs/robotics/content/entries/activities/open-day.md'),
    `---
title: 重复 id 的 Markdown 版本
startAt: '2027-03-01T14:00:00+08:00'
---
正文
`,
    'utf8',
  );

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
  exitStatus = result.status;
  failure = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
}, 120_000);

afterAll(async () => {
  if (tempRoot) await rm(tempRoot, { recursive: true, force: true });
});

describe('loader duplicate detection', () => {
  it('rejects two content files that resolve to the same store id', () => {
    expect(exitStatus).not.toBe(0);
    expect(failure).toContain('重复的内容 id');
    expect(failure).toContain('open-day.md');
    expect(failure).toContain('open-day.mdx');
  });
});
