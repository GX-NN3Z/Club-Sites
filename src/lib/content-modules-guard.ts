import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';

const CONTENT_MODULE_FILES = [
  '.astro/content-modules.mjs',
  '.astro/dev-content-modules.mjs',
];

// The generated map stores module paths as JSON string keys, e.g.
// `["src/clubs/robotics/content/pages/about.mdx", () => import(...)]`.
const MDX_MAPPING_PATH = /"(src\/[^"]*\.mdx)"/g;

/**
 * Collect MDX content sources. Astro 7.5's content module map only contains
 * `.mdx` files (`.md` is loaded through the content loader but never gets a
 * deferred module entry), so `.md` must not be part of the expected set or
 * every build would unnecessarily discard the cache. Any path segment starting
 * with `_` (drafts, examples, archive) is excluded, matching the content
 * loader's rules. When `recursive` is false only direct children are returned,
 * which mirrors the `pages/*.mdx` layout.
 */
async function listMdxFiles(dir: string, recursive: boolean): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('_')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) files.push(...(await listMdxFiles(fullPath, true)));
      continue;
    }
    if (entry.isFile() && /\.mdx$/.test(entry.name)) files.push(fullPath);
  }
  return files.sort();
}

async function listExpectedContentFiles(root: string): Promise<string[]> {
  const files: string[] = [];

  const clubsRoot = path.join(root, 'src/clubs');
  let clubs: Dirent[];
  try {
    clubs = await fs.readdir(clubsRoot, { withFileTypes: true });
  } catch {
    clubs = [];
  }
  for (const club of clubs) {
    if (!club.isDirectory() || club.name.startsWith('_')) continue;
    const contentRoot = path.join(clubsRoot, club.name, 'content');
    files.push(...(await listMdxFiles(path.join(contentRoot, 'entries'), true)));
    files.push(...(await listMdxFiles(path.join(contentRoot, 'pages'), false)));
  }
  files.push(...(await listMdxFiles(path.join(root, 'src/site/content/pages'), false)));

  return files
    .map((file) => path.relative(root, file).split(path.sep).join('/'))
    .filter((relative) => !relative.split('/').some((part) => part.startsWith('_')))
    .sort();
}

function mappedMdxPaths(content: string): string[] {
  const paths = new Set<string>();
  for (const match of content.matchAll(MDX_MAPPING_PATH)) paths.add(match[1]);
  return [...paths];
}

/**
 * A cached `.mdx` mapping is stale when it points at a file that no longer
 * exists (for example after renaming `about.mdx` to `about.md`). Such an
 * import would fail Vite's module resolution during build.
 */
async function hasStaleMdxMapping(
  content: string,
  expected: Set<string>,
  root: string,
): Promise<boolean> {
  for (const mapped of mappedMdxPaths(content)) {
    if (expected.has(mapped)) continue;
    try {
      await fs.access(path.join(root, mapped));
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * Astro 7 caches the content module map in `.astro/content-modules.mjs` (and
 * the dev equivalent). It only maps `.mdx` sources. When new content MDX files
 * are added while a data-store cache already knows about them, the map can stay
 * stale and rendering fails with `UnknownContentCollectionError`. Likewise, a
 * mapping left behind after an `.mdx` file is renamed or removed breaks Vite
 * resolution. Delete the map(s) whenever they do not contain every current MDX
 * source path or still reference a vanished `.mdx` file, so Astro regenerates
 * them. `.md` sources are deliberately not part of the expected set because
 * Astro never adds them to this map.
 *
 * Returns true when at least one cache file was removed.
 */
export async function ensureContentModulesFresh(root: string): Promise<boolean> {
  const expected = await listExpectedContentFiles(root);
  if (expected.length === 0) return false;

  const needles = expected.map((relative) => JSON.stringify(relative));
  const expectedSet = new Set(expected);
  let deleted = false;

  for (const relativeFile of CONTENT_MODULE_FILES) {
    const file = path.join(root, relativeFile);
    let content: string;
    try {
      content = await fs.readFile(file, 'utf8');
    } catch {
      // Missing cache file: nothing to invalidate.
      continue;
    }
    const hasAllExpected = needles.every((needle) => content.includes(needle));
    if (hasAllExpected && !(await hasStaleMdxMapping(content, expectedSet, root))) continue;
    await fs.rm(file, { force: true });
    deleted = true;
  }

  return deleted;
}
