import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureContentModulesFresh } from '../src/lib/content-modules-guard';

const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'club-content-modules-'));
  roots.push(root);
  return root;
}

async function writeSources(root: string, files: string[]): Promise<void> {
  for (const file of files) {
    const fullPath = join(root, file);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, '---\ntitle: 测试\n---\n', 'utf8');
  }
}

async function writeCache(root: string, name: string, paths: string[]): Promise<string> {
  const file = join(root, '.astro', name);
  await mkdir(dirname(file), { recursive: true });
  const entries = paths
    .map((relative) => `[${JSON.stringify(relative)}, () => import("astro:content")]`)
    .join(',');
  await writeFile(file, `export default new Map([${entries}]);\n`, 'utf8');
  return file;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('ensureContentModulesFresh', () => {
  it('deletes a stale module map that is missing a newly added source', async () => {
    const root = await makeRoot();
    const sources = [
      'src/clubs/robotics/content/entries/activities/open-day.mdx',
      'src/clubs/robotics/content/entries/activities/new-talk.mdx',
      'src/clubs/robotics/content/pages/about.mdx',
      'src/site/content/pages/index.mdx',
    ];
    await writeSources(root, sources);
    // The old map knows the original entry and site page but not the new club
    // page or the new MDX entry.
    const cache = await writeCache(root, 'content-modules.mjs', [sources[0], sources[3]]);

    expect(await ensureContentModulesFresh(root)).toBe(true);
    await expect(readFile(cache, 'utf8')).rejects.toThrow();
  });

  it('deletes a map that still points at a removed or renamed .mdx source', async () => {
    const root = await makeRoot();
    const current = [
      'src/clubs/robotics/content/entries/activities/open-day.mdx',
      'src/clubs/robotics/content/pages/about.mdx',
      'src/site/content/pages/index.mdx',
    ];
    await writeSources(root, [...current, 'src/clubs/photography/content/pages/about.md']);
    // All current .mdx files are mapped, but the old photography about.mdx
    // entry survives even though that file is now about.md. Its import would
    // break Vite resolution during build.
    const cache = await writeCache(root, 'content-modules.mjs', [
      ...current,
      'src/clubs/photography/content/pages/about.mdx',
    ]);

    expect(await ensureContentModulesFresh(root)).toBe(true);
    await expect(readFile(cache, 'utf8')).rejects.toThrow();
  });

  it('checks only .mdx sources and ignores .md files in the module map', async () => {
    const root = await makeRoot();
    const mdxSources = [
      'src/clubs/photography/content/entries/activities/photo-walk.mdx',
      'src/clubs/robotics/content/entries/workshops/firmware-lab.mdx',
      'src/clubs/robotics/content/pages/about.mdx',
      'src/site/content/pages/about.mdx',
      'src/site/content/pages/index.mdx',
    ];
    const mdSources = [
      'src/clubs/photography/content/pages/about.md',
      'src/clubs/robotics/content/entries/activities/open-day.md',
      'src/site/content/pages/notes.md',
    ];
    await writeSources(root, [...mdxSources, ...mdSources]);
    // The caches contain every .mdx path; omitting the .md files must not make
    // them stale (Astro's content-modules map never includes .md).
    const contentModules = await writeCache(root, 'content-modules.mjs', mdxSources);
    const devModules = await writeCache(root, 'dev-content-modules.mjs', mdxSources);

    expect(await ensureContentModulesFresh(root)).toBe(false);
    expect(await readFile(contentModules, 'utf8')).toContain(JSON.stringify(mdxSources[1]));
    expect(await readFile(devModules, 'utf8')).toContain(JSON.stringify(mdxSources[4]));
  });

  it('does not delete a cache when only .md sources exist', async () => {
    const root = await makeRoot();
    await writeSources(root, [
      'src/clubs/robotics/content/entries/activities/notes.md',
      'src/clubs/robotics/content/pages/about.md',
      'src/site/content/pages/index.md',
    ]);
    const cache = await writeCache(root, 'content-modules.mjs', [
      'src/clubs/old/content/pages/about.mdx',
    ]);
    // The expected MDX set is empty, so the guard must leave the cache alone.
    expect(await ensureContentModulesFresh(root)).toBe(false);
    expect(await readFile(cache, 'utf8')).toContain('src/clubs/old/content/pages/about.mdx');
  });

  it('ignores underscore-prefixed paths and sources outside the scanned locations', async () => {
    const root = await makeRoot();
    const expected = [
      'src/clubs/robotics/content/entries/activities/open-day.mdx',
      'src/clubs/robotics/content/pages/about.mdx',
      'src/site/content/pages/index.mdx',
    ];
    const excluded = [
      'src/clubs/robotics/content/entries/activities/_draft.mdx',
      'src/clubs/robotics/content/entries/_drafts/idea.mdx',
      'src/clubs/robotics/content/entries/_archive/old.md',
      'src/clubs/robotics/content/entries/activities/_archive/old.md',
      'src/clubs/robotics/content/pages/_hidden.mdx',
      'src/site/content/pages/_draft.md',
      // Non-underscore .md files are not expected either (Astro maps only .mdx).
      'src/clubs/robotics/content/pages/plain.md',
      'src/site/content/pages/plain.md',
      'src/clubs/_draft/content/pages/about.mdx',
      'src/clubs/robotics/content/_examples/pages/example.mdx',
      'src/site/content/other/decoy.mdx',
      // `pages/*` only scans direct children, not subdirectories.
      'src/site/content/pages/nested/decoy.mdx',
      'src/clubs/robotics/content/pages/nested/decoy.mdx',
    ];
    await writeSources(root, [...expected, ...excluded]);
    const cache = await writeCache(root, 'content-modules.mjs', expected);

    // The cache omits every underscore/nested decoy; that is fine because none
    // of them are expected content modules.
    expect(await ensureContentModulesFresh(root)).toBe(false);
    expect(await readFile(cache, 'utf8')).toContain(JSON.stringify(expected[0]));
  });

  it('does nothing when cache files or expected sources are missing', async () => {
    const noCache = await makeRoot();
    await writeSources(noCache, ['src/clubs/robotics/content/entries/activities/open-day.mdx']);
    expect(await ensureContentModulesFresh(noCache)).toBe(false);

    const noSources = await makeRoot();
    const staleCache = await writeCache(noSources, 'content-modules.mjs', [
      'src/clubs/old/content/pages/about.mdx',
    ]);
    // With no current sources there is no expectation to compare against.
    expect(await ensureContentModulesFresh(noSources)).toBe(false);
    expect(await readFile(staleCache, 'utf8')).toContain('src/clubs/old/content/pages/about.mdx');
  });

  it('removes only the stale dev module map when the production map is complete', async () => {
    const root = await makeRoot();
    const sources = [
      'src/clubs/robotics/content/entries/activities/open-day.mdx',
      'src/clubs/robotics/content/pages/about.mdx',
      'src/site/content/pages/about.mdx',
    ];
    await writeSources(root, sources);
    const staleDev = await writeCache(root, 'dev-content-modules.mjs', sources.slice(0, 2));
    const complete = await writeCache(root, 'content-modules.mjs', sources);

    expect(await ensureContentModulesFresh(root)).toBe(true);
    await expect(readFile(staleDev, 'utf8')).rejects.toThrow();
    expect(await readFile(complete, 'utf8')).toContain(JSON.stringify(sources[2]));
  });
});
