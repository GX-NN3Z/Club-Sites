import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import type { ImageMetadata } from 'astro';
import type { AssetRecord } from '../schemas/assets';

export type RawContent = {
  kind: 'entry' | 'site-page' | 'club-page';
  data: Record<string, unknown>;
  filePath: string;
  body?: string;
  contentEntry?: unknown;
  /**
   * Examples mirror the real content tree under a `_examples/` directory. The
   * analysis path is the real path they would have, so the same validator and
   * diagnostics apply while routing stays off.
   */
  analysisFilePath?: string;
  example?: boolean;
};

export type TemplateFiles = {
  site: string[];
  clubs: Record<string, string[]>;
};

export type RawSiteInput = {
  root: string;
  siteMetaRaw: unknown;
  typesMetaRaw: unknown;
  clubMetaRaw: Record<string, unknown>;
  contents: RawContent[];
  assetFiles: AssetRecord[];
  imageMetadata: Map<string, ImageMetadata>;
  assetUrls: Map<string, string>;
  templateFiles: TemplateFiles;
  componentFiles: TemplateFiles;
};

async function readTextIfExists(file: string): Promise<string | undefined> {
  if (!existsSync(file)) return undefined;
  return fs.readFile(file, 'utf8');
}

async function readYaml(file: string): Promise<unknown> {
  const text = await readTextIfExists(file);
  if (text === undefined) return undefined;
  try {
    return parseYaml(text);
  } catch (error) {
    throw new Error(`${file}: YAML 解析失败: ${(error as Error).message}`);
  }
}

async function listDirs(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort();
}

async function walkFiles(dir: string, onFile: (abs: string) => void): Promise<void> {
  if (!existsSync(dir)) return;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('_')) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(abs, onFile);
    } else if (entry.isFile()) {
      onFile(abs);
    }
  }
}

async function listAstroNames(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.astro') && !entry.name.startsWith('_'))
    .map((entry) => entry.name.slice(0, -'.astro'.length))
    .sort();
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function addAsset(
  output: AssetRecord[],
  root: string,
  filePath: string,
  scope: AssetRecord['scope'],
  logical: string,
  club?: string,
  entryId?: string,
): void {
  const key =
    scope === 'site'
      ? `site:${logical}`
      : scope === 'club'
        ? `club:${club}/${logical}`
        : `entry:${club}/${entryId}/${logical}`;
  output.push({
    key,
    filePath: toPosix(path.relative(root, filePath)),
    scope,
    club,
    entryId,
    logical,
  });
}

export async function scanAssetFiles(root: string): Promise<AssetRecord[]> {
  const output: AssetRecord[] = [];

  const siteAssets = path.join(root, 'src/site/content/assets');
  await walkFiles(siteAssets, (abs) => {
    const logical = toPosix(path.relative(siteAssets, abs));
    addAsset(output, root, abs, 'site', logical);
  });

  const clubsDir = path.join(root, 'src/clubs');
  for (const club of await listDirs(clubsDir)) {
    const clubAssets = path.join(root, 'src/clubs', club, 'content/assets');

    const entriesDir = path.join(clubAssets, 'entries');
    for (const entryId of await listDirs(entriesDir)) {
      const entryDir = path.join(entriesDir, entryId);
      await walkFiles(entryDir, (abs) => {
        const logical = toPosix(path.relative(entryDir, abs));
        addAsset(output, root, abs, 'entry', logical, club, entryId);
      });
    }

    const sharedDir = path.join(clubAssets, 'shared');
    await walkFiles(sharedDir, (abs) => {
      const logical = toPosix(path.relative(sharedDir, abs));
      addAsset(output, root, abs, 'club', logical, club);
    });
  }

  return output.sort((a, b) => a.key.localeCompare(b.key));
}

async function readTemplateFiles(root: string): Promise<TemplateFiles> {
  const site = await listAstroNames(path.join(root, 'src/site/templates'));
  const clubs: Record<string, string[]> = {};
  for (const club of await listDirs(path.join(root, 'src/clubs'))) {
    const names = await listAstroNames(path.join(root, 'src/clubs', club, 'templates'));
    if (names.length > 0) clubs[club] = names;
  }
  return { site, clubs };
}

async function readComponentFiles(root: string): Promise<TemplateFiles> {
  const site = await listAstroNames(path.join(root, 'src/site/components'));
  const clubs: Record<string, string[]> = {};
  for (const club of await listDirs(path.join(root, 'src/clubs'))) {
    const names = await listAstroNames(path.join(root, 'src/clubs', club, 'components'));
    if (names.length > 0) clubs[club] = names;
  }
  return { site, clubs };
}

export async function readRawSiteInput(
  root: string,
  contents: RawContent[],
  imageMetadata = new Map<string, ImageMetadata>(),
  assetUrls = new Map<string, string>(),
): Promise<RawSiteInput> {
  const siteMetaRaw = await readYaml(path.join(root, 'src/site/content/meta.yaml'));
  const typesMetaRaw = await readYaml(path.join(root, 'src/site/content/types.yaml'));

  const clubMetaRaw: Record<string, unknown> = {};
  for (const club of await listDirs(path.join(root, 'src/clubs'))) {
    clubMetaRaw[club] = await readYaml(path.join(root, 'src/clubs', club, 'meta.yaml'));
  }

  const assetFiles = await scanAssetFiles(root);
  for (const asset of assetFiles) {
    asset.image = imageMetadata.get(asset.filePath);
    asset.url = assetUrls.get(asset.filePath);
    asset.bytes = (await fs.stat(path.join(root, asset.filePath))).size;
  }

  return {
    root,
    siteMetaRaw,
    typesMetaRaw,
    clubMetaRaw,
    contents,
    assetFiles,
    imageMetadata,
    assetUrls,
    templateFiles: await readTemplateFiles(root),
    componentFiles: await readComponentFiles(root),
  };
}

/**
 * Map an example's mirrored path to the canonical content path it stands in
 * for. Example directories never enter routing; only validation uses them.
 */
export function canonicalContentPath(filePath: string): string {
  return filePath
    .replace(
      /^(src\/clubs\/[^/]+\/content\/)_examples\/entries\//,
      '$1entries/',
    )
    .replace(
      /^(src\/clubs\/[^/]+\/content\/)_examples\/pages\//,
      '$1pages/',
    )
    .replace(/^(src\/site\/content\/)_examples\/pages\//, '$1pages/');
}
