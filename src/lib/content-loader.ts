import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Loader, LoaderContext } from 'astro/loaders';
import { typeFromDir } from '../schemas/content-types';
import {
  canonicalContentPath,
  readRawSiteInput,
  type RawContent,
} from './site-files';
import { analyzeSite } from './site-model';
import { formatDiagnostics } from './diagnostics';

const ENTRY_PATH =
  /^src\/clubs\/([^/]+)\/content\/entries\/([^/]+)\/([^/]+)\.(md|mdx|ya?ml)$/;
const SITE_PAGE_PATH = /^src\/site\/content\/pages\/(index|about)\.(md|mdx)$/;
const CONTENT_EXTENSIONS = new Set(['.md', '.mdx', '.yaml', '.yml']);

/**
 * Astro's content entry types know how to parse Markdown/MDX frontmatter and
 * YAML using Astro's own parsers. The loader uses those same entry types, so
 * this is not a second parser: it only adds the path-derived fields before
 * handing data to the collection schema.
 */
type EntryTypeLike = {
  extensions?: string[];
  getEntryInfo: (options: {
    contents: string;
    fileUrl: URL;
  }) => Promise<{ data: Record<string, unknown>; body?: string }>;
  getRenderFunction?: (
    config: unknown,
  ) => Promise<
    (
      entry: {
        id: string;
        data: Record<string, unknown>;
        body?: string;
        filePath?: string;
        digest: string;
      },
      options?: { collection: unknown },
    ) => Promise<{ html: string; metadata?: { imagePaths?: string[] } }>
  >;
  contentModuleTypes?: string;
};

type InternalLoaderContext = LoaderContext & {
  entryTypes?: Map<string, EntryTypeLike>;
  collectionMetadata?: unknown;
};

type PendingEntry = {
  id: string;
  data: Record<string, unknown>;
  body?: string;
  filePath: string;
  digest: string;
  rendered?: { html: string; metadata?: { imagePaths?: string[] } };
  assetImports?: string[];
  deferredRender?: boolean;
};

type PreparedContent = {
  pending: PendingEntry[];
  examples: RawContent[];
};

function toPosix(value: string): string {
  return value.split('\\').join('/');
}

function relativePath(root: string, file: string): string {
  return toPosix(path.relative(root, file));
}

async function listDirectories(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

async function listFiles(dir: string): Promise<string[]> {
  const output: string[] = [];
  async function walk(current: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      // `_`-prefixed files and directories are drafts/private by convention.
      if (entry.name.startsWith('_')) continue;
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(abs);
      } else if (entry.isFile()) {
        output.push(abs);
      }
    }
  }
  await walk(dir);
  return output.sort();
}

type DiscoveredFile = {
  absolute: string;
  relative: string;
  isExample: boolean;
};

async function discoverFiles(rootDir: string): Promise<DiscoveredFile[]> {
  const srcDir = path.join(rootDir, 'src');
  const files: DiscoveredFile[] = [];

  for (const club of await listDirectories(path.join(srcDir, 'clubs'))) {
    const clubContent = path.join(srcDir, 'clubs', club, 'content');
    for (const file of await listFiles(path.join(clubContent, 'entries'))) {
      if (CONTENT_EXTENSIONS.has(path.extname(file).toLowerCase())) {
        files.push({
          absolute: file,
          relative: relativePath(rootDir, file),
          isExample: false,
        });
      }
    }
    for (const file of await listFiles(path.join(clubContent, '_examples', 'entries'))) {
      if (CONTENT_EXTENSIONS.has(path.extname(file).toLowerCase())) {
        files.push({
          absolute: file,
          relative: relativePath(rootDir, file),
          isExample: true,
        });
      }
    }
  }

  const siteContent = path.join(srcDir, 'site', 'content');
  for (const file of await listFiles(path.join(siteContent, 'pages'))) {
    if (CONTENT_EXTENSIONS.has(path.extname(file).toLowerCase())) {
      files.push({
        absolute: file,
        relative: relativePath(rootDir, file),
        isExample: false,
      });
    }
  }
  for (const file of await listFiles(path.join(siteContent, '_examples', 'pages'))) {
    if (CONTENT_EXTENSIONS.has(path.extname(file).toLowerCase())) {
      files.push({
        absolute: file,
        relative: relativePath(rootDir, file),
        isExample: true,
      });
    }
  }

  return files.sort((a, b) => a.relative.localeCompare(b.relative));
}

function getEntryType(
  context: InternalLoaderContext,
  extension: string,
): EntryTypeLike {
  const entryType = context.entryTypes?.get(extension);
  if (!entryType) {
    throw new Error(`Astro 没有为扩展名 "${extension}" 注册内容类型解析器`);
  }
  return entryType;
}

/**
 * Inject path-derived identity. For entries kind/page are never injected: the
 * model treats them as forbidden author fields. Site pages get kind/page only
 * when absent so an author conflict still reaches the model's clearer error.
 */
function injectIdentity(
  filePath: string,
  raw: Record<string, unknown>,
  options: { example?: boolean } = {},
): {
  kind: 'entry' | 'site-page';
  data: Record<string, unknown>;
  canonicalPath: string;
} | undefined {
  const canonicalPath = options.example ? canonicalContentPath(filePath) : filePath;
  const entryMatch = ENTRY_PATH.exec(canonicalPath);
  if (entryMatch) {
    const [, club, dir] = entryMatch;
    const type = typeFromDir(dir);
    if (!type) {
      if (options.example) return undefined;
      throw new Error(`${filePath}: 未知的 type 目录 "${dir}"`);
    }
    const data: Record<string, unknown> = { ...raw };
    if (data.club === undefined) data.club = club;
    if (data.type === undefined) data.type = type;
    return { kind: 'entry', data, canonicalPath };
  }

  const pageMatch = SITE_PAGE_PATH.exec(canonicalPath);
  if (pageMatch) {
    const data: Record<string, unknown> = { ...raw };
    if (data.kind === undefined) data.kind = 'site-page';
    if (data.page === undefined) data.page = pageMatch[1];
    return { kind: 'site-page', data, canonicalPath };
  }

  return undefined;
}

export function clubContentLoader(): Loader {
  return {
    name: 'club-content-loader',
    load: async (rawContext) => {
      const context = rawContext as InternalLoaderContext;
      const rootDir = fileURLToPath(context.config.root);
      const srcDir = path.join(rootDir, 'src');
      const renderFunctions = new WeakMap<
        EntryTypeLike,
        Awaited<ReturnType<NonNullable<EntryTypeLike['getRenderFunction']>>>
      >();

      /**
       * Parse every discovered file into pending store entries and examples.
       * Nothing is written to the store yet, so a duplicate ID or a validation
       * error cannot leave a half-updated collection behind.
       */
      async function prepare(): Promise<PreparedContent> {
        const files = await discoverFiles(rootDir);
        const pending: PendingEntry[] = [];
        const examples: RawContent[] = [];
        const seenIds = new Map<string, string>();

        for (const file of files) {
          const extension = path.extname(file.relative).toLowerCase();
          const entryType = getEntryType(context, extension);
          const contents = await fs.readFile(file.absolute, 'utf8');
          const info = await entryType.getEntryInfo({
            contents,
            fileUrl: pathToFileURL(file.absolute),
          });
          const identity = injectIdentity(file.relative, info.data, {
            example: file.isExample,
          });

          if (file.isExample) {
            examples.push({
              kind: identity?.kind ?? 'entry',
              data: identity?.data ?? info.data,
              filePath: file.relative,
              analysisFilePath: identity?.canonicalPath,
              example: true,
              body: info.body,
            });
            continue;
          }

          if (!identity) {
            throw new Error(
              `${file.relative}: 内容文件必须位于 clubs/*/content/entries/{type}/ 或 site/content/pages/`,
            );
          }

          const id = toPosix(
            path.relative(srcDir, file.absolute).replace(/\.[^.]+$/, ''),
          );
          const previous = seenIds.get(id);
          if (previous) {
            throw new Error(
              `重复的内容 id "${id}"：${previous} 与 ${file.relative}；同一路径只能有一个文件（不同扩展名也算重复）`,
            );
          }
          seenIds.set(id, file.relative);
          const digest = context.generateDigest(contents);

          // parseData validates the final union (entry or site page). Because
          // identity fields were injected above, the collection schema can be
          // strict and `getCollection` gets a typed union instead of `any`.
          const parsed = await context.parseData({
            id,
            data: identity.data,
            filePath: file.absolute,
          });

          const next: PendingEntry = {
            id,
            data: parsed,
            body: info.body,
            filePath: file.relative,
            digest,
          };

          const hasDeferredRender = 'contentModuleTypes' in entryType;
          if (entryType.getRenderFunction && !hasDeferredRender) {
            let render = renderFunctions.get(entryType);
            if (!render) {
              render = await entryType.getRenderFunction(context.config);
              renderFunctions.set(entryType, render);
            }
            const rendered = await render(
              {
                id,
                data: parsed,
                body: info.body,
                filePath: file.absolute,
                digest,
              },
              { collection: context.collectionMetadata },
            );
            next.rendered = rendered;
            next.assetImports = rendered.metadata?.imagePaths;
          } else if (hasDeferredRender) {
            next.deferredRender = true;
          }

          pending.push(next);
        }

        return { pending, examples };
      }

      async function validatePrepared(prepared: PreparedContent): Promise<void> {
        const contents: RawContent[] = prepared.pending.map((entry) => ({
          kind: SITE_PAGE_PATH.test(entry.filePath) ? 'site-page' : 'entry',
          data: entry.data,
          filePath: entry.filePath,
          body: entry.body,
        }));
        contents.push(...prepared.examples);

        const raw = await readRawSiteInput(rootDir, contents);
        const { diagnostics } = analyzeSite(raw);
        const warnings = diagnostics.filter((item) => item.severity === 'warning');
        for (const warning of warnings) {
          context.logger.warn(formatDiagnostics([warning]));
        }
        const errors = diagnostics.filter((item) => item.severity === 'error');
        if (errors.length > 0) {
          throw new Error(formatDiagnostics(diagnostics));
        }
      }

      function commit(prepared: PreparedContent): void {
        const untouched = new Set(context.store.keys());
        for (const entry of prepared.pending) {
          untouched.delete(entry.id);
          const value = {
            id: entry.id,
            data: entry.data,
            body: entry.body,
            filePath: entry.filePath,
            digest: entry.digest,
            ...(entry.rendered
              ? { rendered: entry.rendered, assetImports: entry.assetImports }
              : entry.deferredRender
                ? { deferredRender: true }
                : {}),
          };
          context.store.set(value);
        }
        for (const id of untouched) context.store.delete(id);
      }

      async function reload(): Promise<void> {
        const prepared = await prepare();
        await validatePrepared(prepared);
        commit(prepared);
      }

      await reload();

      const watcher = context.watcher;
      if (!watcher) return;

      let timer: ReturnType<typeof setTimeout> | undefined;
      let lastFile = '';
      let queue: Promise<void> = Promise.resolve();

      const schedule = (file: string): void => {
        const relative = relativePath(rootDir, file);
        if (
          !/^src\/(clubs\/[^/]+\/(meta\.yaml|content\/)|site\/content\/)/.test(relative)
        ) {
          return;
        }
        lastFile = relative;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = undefined;
          queue = queue.then(async () => {
            try {
              await reload();
              context.logger.info(`Reloaded content from ${lastFile}`);
            } catch (error) {
              // Keep the previous good store contents when validation fails.
              context.logger.error(
                error instanceof Error ? error.message : String(error),
              );
            }
          });
        }, 75);
      };

      for (const directory of [
        path.join(srcDir, 'clubs'),
        path.join(srcDir, 'site', 'content'),
      ]) {
        watcher.add(directory);
      }
      watcher.on('change', schedule);
      watcher.on('add', schedule);
      watcher.on('unlink', schedule);
    },
  };
}
