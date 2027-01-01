import { getCollection } from 'astro:content';
import { root as astroRoot } from 'astro:config/server';
import { fileURLToPath } from 'node:url';
import {
  buildSiteModel,
  CLUB_PAGE_PATH,
  SITE_PAGE_PATH,
  type SiteModel,
} from './site-model';
import { readRawSiteInput, type RawContent } from './site-files';
import { imageMetadata } from './image-index';
import { assetUrls } from './asset-url-index';

/**
 * Page-side adapter: reads the Astro content layer and builds the typed model.
 * The preflight already validated the same inputs in the content loader.
 */
type SiteModelCache = Map<string, Promise<SiteModel>>;
const CACHE_KEY = Symbol.for('club-site.load-site-cache');

function getCache(): SiteModelCache {
  const globalStore = globalThis as unknown as Record<symbol, SiteModelCache | undefined>;
  globalStore[CACHE_KEY] ??= new Map();
  return globalStore[CACHE_KEY]!;
}

/** Test helper: drop the process-wide build cache. */
export function clearSiteModelCache(): void {
  getCache().clear();
}

async function build(root: string): Promise<SiteModel> {
  const entries = await getCollection('content');
  const contents: RawContent[] = entries.map((entry) => {
    const filePath = (entry.filePath ?? '').split('\\').join('/');
    const kind: RawContent['kind'] = SITE_PAGE_PATH.test(filePath)
      ? 'site-page'
      : CLUB_PAGE_PATH.test(filePath)
        ? 'club-page'
        : 'entry';
    return {
      kind,
      data: entry.data as Record<string, unknown>,
      filePath,
      body: entry.body,
      contentEntry: entry,
    };
  });

  const raw = await readRawSiteInput(root, contents, imageMetadata, assetUrls);
  return buildSiteModel(raw);
}

export async function loadSite(rootDir = fileURLToPath(astroRoot)): Promise<SiteModel> {
  // Builds are read-only and multiple pages call loadSite; reuse one model per
  // root. In dev we rebuild so content/meta edits are reflected immediately.
  if (!import.meta.env.PROD) return build(rootDir);

  const cache = getCache();
  const existing = cache.get(rootDir);
  if (existing) return existing;

  const pending = build(rootDir);
  cache.set(rootDir, pending);
  try {
    return await pending;
  } catch (error) {
    cache.delete(rootDir);
    throw error;
  }
}
