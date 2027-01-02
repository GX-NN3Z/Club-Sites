import { createHash } from 'node:crypto';
import { promises as fs, type Dirent } from 'node:fs';
import path from 'node:path';
import * as fontkit from 'fontkit';
import type { Font } from 'fontkit';
import subsetFont from 'subset-font';

// `fontkit`'s package types expose the browser entry point; the Node entry
// (used here) adds the synchronous `openSync` helper we need for cmap checks.
const fontkitNode = fontkit as unknown as { openSync(file: string): Font };

/**
 * Generated font subsets replace the chunked `@fontsource` stylesheets.
 *
 * Chinese webfonts are split into dozens of `unicode-range` chunks; a single
 * page still downloads many of them and whole-site text swaps from the fallback
 * font once they finish. Shipping one small CJK face plus one Latin face per
 * weight keeps the download small enough to preload in the page head.
 *
 * Production scans the built HTML (the characters actually rendered) and
 * injects the subset CSS and preload links into every page. The dev server
 * cannot wait for a build, so it scans the source tree instead and writes
 * ignored files under `src/generated/fonts` + `public/generated/fonts` for
 * `BaseLayout` to import. Tests and `astro check` also generate the dev files
 * so the imports resolve; production removes the copied dev fonts from `dist`
 * before writing the rendered subsets.
 */

const FONT_GENERATOR_VERSION = 2;
const SOURCE_EXTENSIONS = new Set([
  '.astro',
  '.md',
  '.mdx',
  '.yaml',
  '.yml',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
]);
const PRINTABLE_ASCII = Array.from({ length: 0x7f - 0x20 }, (_, index) =>
  String.fromCodePoint(0x20 + index),
).join('');

const generatedDirParts = ['src', 'generated', 'fonts'];
const publicFontsDirParts = ['public', 'generated', 'fonts'];
const builtFontsDirParts = ['generated', 'fonts'];
const stylesFileName = 'styles.css';
const preloadsFileName = 'preloads.ts';
const metaFileName = 'meta.json';

/** Must match the placeholder comment in `BaseLayout.astro`. */
const FONT_HEAD_MARKER = '<!--club-site-fonts-->';

type FontSource = {
  family: string;
  weight: number;
  /** File stem shared by the generated CJK/Latin files. */
  slug: string;
  package: string;
  cjkFile: string;
  latinFile: string;
};

function notoSource(weight: number): FontSource {
  return {
    family: 'Noto Sans SC',
    weight,
    slug: `noto-sans-sc-${weight}`,
    package: 'noto-sans-sc',
    cjkFile: `noto-sans-sc-chinese-simplified-${weight}-normal.woff2`,
    latinFile: `noto-sans-sc-latin-${weight}-normal.woff2`,
  };
}

const FONT_SOURCES: FontSource[] = [
  {
    family: 'ZCOOL QingKe HuangYou',
    weight: 400,
    slug: 'zcool-qingke-huangyou-400',
    package: 'zcool-qingke-huangyou',
    cjkFile: 'zcool-qingke-huangyou-chinese-simplified-400-normal.woff2',
    latinFile: 'zcool-qingke-huangyou-latin-400-normal.woff2',
  },
  notoSource(400),
  notoSource(500),
  notoSource(700),
];

export type GenerateFontSubsetsResult = {
  changed: boolean;
  charsetSize: number;
  /** Generated font file names (relative to the output font directory). */
  files: string[];
  totalBytes: number;
};

export type BuildFontSubsets = {
  charsetSize: number;
  files: string[];
  totalBytes: number;
  css: string;
  preloads: string[];
};

type FontMeta = {
  version: number;
  key: string;
  base: string;
  files: string[];
};

type GeneratedFont = {
  name: string;
  url: string;
  css: string;
  buffer: Buffer;
};

function normalizeBase(base: string): string {
  if (!base || base === '/') return '/';
  const withLeadingSlash = base.startsWith('/') ? base : `/${base}`;
  return withLeadingSlash.endsWith('/') ? withLeadingSlash : `${withLeadingSlash}/`;
}

function fontSourcePath(root: string, source: FontSource, fileName: string): string {
  return path.join(root, 'node_modules', '@fontsource', source.package, 'files', fileName);
}

function outputPath(root: string, parts: string[], fileName: string): string {
  return path.join(root, ...parts, fileName);
}

function hashBuffer(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex').slice(0, 10);
}

function formatCodePoint(codePoint: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Build a compact CSS `unicode-range` value from the characters actually
 * included in a subset. Adjacent code points are merged, which keeps the
 * generated CSS small (the source `@fontsource` ranges are tens of kilobytes).
 */
export function formatUnicodeRange(codePoints: Iterable<number>): string {
  const sorted = [...new Set(codePoints)].sort((left, right) => left - right);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let start = sorted[0];
  let end = start;
  const flush = () => {
    ranges.push(
      start === end
        ? formatCodePoint(start)
        : `${formatCodePoint(start)}-${formatCodePoint(end).slice(2)}`,
    );
  };

  for (let index = 1; index < sorted.length; index += 1) {
    const codePoint = sorted[index];
    if (codePoint === end + 1) {
      end = codePoint;
      continue;
    }
    flush();
    start = codePoint;
    end = codePoint;
  }
  flush();
  return ranges.join(', ');
}

function joinUrl(base: string, ...segments: string[]): string {
  const suffix = segments.map((segment) => segment.replace(/^\/+|\/+$/g, '')).join('/');
  return `${normalizeBase(base)}${suffix}`;
}

async function listSourceFiles(dir: string): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    // `_drafts`, `_archive`, `_examples` and other underscore-prefixed paths
    // are not part of the built site, so they must not enlarge the subsets.
    if (entry.name.startsWith('_')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(fullPath)));
      continue;
    }
    if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

async function listHtmlFiles(dir: string): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listHtmlFiles(fullPath)));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.html')) files.push(fullPath);
  }
  return files;
}

function collectCharacters(text: string, target: Set<string>): void {
  for (const char of text) {
    const codePoint = char.codePointAt(0);
    if (codePoint !== undefined && codePoint >= 0x20 && codePoint !== 0x7f) target.add(char);
  }
}

function sortCharacters(chars: Iterable<string>): string[] {
  return [...chars].sort((left, right) => left.codePointAt(0)! - right.codePointAt(0)!);
}

/**
 * Collect every character that can be rendered by the site. The dev server
 * scans the source tree (templates, content, meta and helper strings) instead
 * of a single rendered page so new pages and newly published content stay
 * covered without maintaining a hand-written charset.
 */
export async function collectSiteCharset(root: string): Promise<string[]> {
  const srcRoot = path.join(root, 'src');
  const generatedRoot = path.join(srcRoot, 'generated');
  const chars = new Set<string>();

  for (const file of await listSourceFiles(srcRoot)) {
    if (file.startsWith(`${generatedRoot}${path.sep}`)) continue;
    collectCharacters(await fs.readFile(file, 'utf8'), chars);
  }

  return sortCharacters(chars);
}

/**
 * Collect the characters of the built HTML. This includes visible text and
 * text-bearing attributes such as `alt`/`aria-label`; ASCII is always covered
 * separately because the Latin faces ship the full printable ASCII range.
 */
export async function collectRenderedCharset(distRoot: string): Promise<string[]> {
  const chars = new Set<string>();
  for (const file of await listHtmlFiles(distRoot)) {
    collectCharacters(await fs.readFile(file, 'utf8'), chars);
  }
  return sortCharacters(chars);
}

async function sourceStatsKey(root: string): Promise<string> {
  const stats: string[] = [];
  for (const source of FONT_SOURCES) {
    for (const fileName of [source.cjkFile, source.latinFile]) {
      const stat = await fs.stat(fontSourcePath(root, source, fileName));
      stats.push(`${source.package}/${fileName}:${stat.size}:${stat.mtimeMs}`);
    }
  }
  return stats.join('\n');
}

async function readMeta(root: string): Promise<FontMeta | undefined> {
  try {
    const raw = await fs.readFile(outputPath(root, generatedDirParts, metaFileName), 'utf8');
    const meta = JSON.parse(raw) as FontMeta;
    if (meta.version !== FONT_GENERATOR_VERSION || typeof meta.key !== 'string') return undefined;
    return meta;
  } catch {
    return undefined;
  }
}

async function existingOutputsIntact(root: string, meta: FontMeta): Promise<boolean> {
  try {
    await Promise.all([
      fs.access(outputPath(root, generatedDirParts, stylesFileName)),
      fs.access(outputPath(root, generatedDirParts, preloadsFileName)),
      ...meta.files.map((file) => fs.access(outputPath(root, publicFontsDirParts, file))),
    ]);
    return true;
  } catch {
    return false;
  }
}

function fontFaceCss(source: FontSource, url: string, unicodeRange: string): string {
  return [
    '@font-face {',
    `  font-family: '${source.family}';`,
    '  font-style: normal;',
    `  font-weight: ${source.weight};`,
    '  font-display: swap;',
    `  src: url('${url}') format('woff2');`,
    `  unicode-range: ${unicodeRange};`,
    '}',
  ].join('\n');
}

function stylesheetCss(generated: GeneratedFont[]): string {
  return [
    '/* Generated by src/lib/font-subsets.ts. Do not edit. */',
    ...generated.map((font) => font.css),
    '',
  ].join('\n');
}

function preloadsSource(urls: string[]): string {
  return [
    '// Generated by src/lib/font-subsets.ts. Do not edit.',
    'export const fontPreloads = [',
    ...urls.map((url) => `  '${url}',`),
    '] as const;',
    '',
  ].join('\n');
}

async function buildSubsetFonts({
  root,
  base,
  chars,
}: {
  root: string;
  base: string;
  chars: string[];
}): Promise<GeneratedFont[]> {
  const normalizedBase = normalizeBase(base);
  const generated: GeneratedFont[] = [];

  for (const source of FONT_SOURCES) {
    const cjkPath = fontSourcePath(root, source, source.cjkFile);
    const latinPath = fontSourcePath(root, source, source.latinFile);
    const [cjkBuffer, latinBuffer] = await Promise.all([
      fs.readFile(cjkPath),
      fs.readFile(latinPath),
    ]);
    const cjkFont = fontkitNode.openSync(cjkPath);
    const latinFont = fontkitNode.openSync(latinPath);

    // Latin punctuation (quotes, dashes, …) lives in the Latin face while
    // full-width CJK punctuation lives in the Chinese face; decide per glyph
    // so the two generated unicode-ranges never overlap.
    const latinChars = new Set<string>(PRINTABLE_ASCII);
    const cjkChars: string[] = [];
    for (const char of chars) {
      const codePoint = char.codePointAt(0)!;
      if (codePoint >= 0x20 && codePoint <= 0x7e) continue;
      if (latinFont.hasGlyphForCodePoint(codePoint)) latinChars.add(char);
      else if (cjkFont.hasGlyphForCodePoint(codePoint)) cjkChars.push(char);
    }

    const sortedLatinChars = sortCharacters(latinChars);
    if (cjkChars.length > 0) {
      const buffer = await subsetFont(cjkBuffer, cjkChars.join(''), { targetFormat: 'woff2' });
      const name = `${source.slug}-${hashBuffer(buffer)}.woff2`;
      const url = joinUrl(normalizedBase, 'generated', 'fonts', name);
      generated.push({
        name,
        url,
        buffer,
        css: fontFaceCss(
          source,
          url,
          formatUnicodeRange(cjkChars.map((char) => char.codePointAt(0)!)),
        ),
      });
    }

    const latinSubset = await subsetFont(latinBuffer, sortedLatinChars.join(''), {
      targetFormat: 'woff2',
    });
    const latinName = `${source.slug}-latin-${hashBuffer(latinSubset)}.woff2`;
    const latinUrl = joinUrl(normalizedBase, 'generated', 'fonts', latinName);
    generated.push({
      name: latinName,
      url: latinUrl,
      buffer: latinSubset,
      css: fontFaceCss(
        source,
        latinUrl,
        formatUnicodeRange(sortedLatinChars.map((char) => char.codePointAt(0)!)),
      ),
    });
  }

  return generated;
}

/**
 * Generate (or reuse) the dev/tooling font subsets from the source tree.
 * Returns `changed: false` when the existing outputs already match the source
 * text, base path and font files; the dev watcher uses this to avoid reloading
 * for edits that do not affect the character set. Builds additionally replace
 * the copied dev fonts with rendered subsets (see `generateBuildFontSubsets`).
 */
export async function generateFontSubsets({
  root,
  base,
}: {
  root: string;
  base: string;
}): Promise<GenerateFontSubsetsResult> {
  const normalizedBase = normalizeBase(base);
  const chars = await collectSiteCharset(root);
  const key = createHash('sha256')
    .update(
      JSON.stringify({
        version: FONT_GENERATOR_VERSION,
        base: normalizedBase,
        chars,
        sources: await sourceStatsKey(root),
      }),
    )
    .digest('hex');

  const meta = await readMeta(root);
  if (meta && meta.key === key && (await existingOutputsIntact(root, meta))) {
    let totalBytes = 0;
    for (const file of meta.files) {
      totalBytes += (await fs.stat(outputPath(root, publicFontsDirParts, file))).size;
    }
    return { changed: false, charsetSize: chars.length, files: meta.files, totalBytes };
  }

  const generated = await buildSubsetFonts({ root, base: normalizedBase, chars });
  const fontsDir = path.join(root, ...publicFontsDirParts);
  const stylesPath = outputPath(root, generatedDirParts, stylesFileName);
  const preloadsPath = outputPath(root, generatedDirParts, preloadsFileName);
  const metaPath = outputPath(root, generatedDirParts, metaFileName);

  await fs.rm(fontsDir, { recursive: true, force: true });
  await fs.mkdir(fontsDir, { recursive: true });
  await fs.mkdir(path.dirname(stylesPath), { recursive: true });
  for (const font of generated) {
    await fs.writeFile(path.join(fontsDir, font.name), font.buffer);
  }
  await fs.writeFile(stylesPath, stylesheetCss(generated));
  await fs.writeFile(preloadsPath, preloadsSource(generated.map((font) => font.url)));

  const files = generated.map((font) => font.name);
  const totalBytes = generated.reduce((total, font) => total + font.buffer.length, 0);
  const nextMeta: FontMeta = { version: FONT_GENERATOR_VERSION, key, base: normalizedBase, files };
  await fs.writeFile(metaPath, `${JSON.stringify(nextMeta, null, 2)}\n`);

  return { changed: true, charsetSize: chars.length, files, totalBytes };
}

/**
 * Build the production font subsets from the rendered HTML. Replaces any dev
 * fonts copied from `public/generated/fonts` so the output only contains the
 * rendered subset files.
 */
export async function generateBuildFontSubsets({
  root,
  base,
  distRoot,
}: {
  root: string;
  base: string;
  distRoot: string;
}): Promise<BuildFontSubsets> {
  const normalizedBase = normalizeBase(base);
  const chars = await collectRenderedCharset(distRoot);
  const generated = await buildSubsetFonts({ root, base: normalizedBase, chars });

  const fontsDir = path.join(distRoot, ...builtFontsDirParts);
  await fs.rm(fontsDir, { recursive: true, force: true });
  await fs.mkdir(fontsDir, { recursive: true });
  for (const font of generated) {
    await fs.writeFile(path.join(fontsDir, font.name), font.buffer);
  }

  const css = stylesheetCss(generated);
  const files = generated.map((font) => font.name);
  return {
    charsetSize: chars.length,
    files,
    totalBytes: generated.reduce((total, font) => total + font.buffer.length, 0),
    css,
    preloads: generated.map((font) => font.url),
  };
}

function escapeAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

/**
 * Inject preload links + the inline `@font-face` stylesheet into every built
 * HTML page. `BaseLayout` leaves a placeholder comment right after the meta
 * tags (and before the site stylesheets) so the charset stays first; if a page
 * ever lacks the marker, inject before `</head>` so it still gets the fonts.
 */
export async function injectBuildFonts({
  distRoot,
  css,
  preloads,
}: {
  distRoot: string;
  css: string;
  preloads: string[];
}): Promise<number> {
  const markup = [
    ...preloads.map(
      (url) =>
        `<link rel="preload" href="${escapeAttribute(url)}" as="font" type="font/woff2" crossorigin>`,
    ),
    `<style>${css}</style>`,
  ].join('');

  let pages = 0;
  for (const file of await listHtmlFiles(distRoot)) {
    const html = await fs.readFile(file, 'utf8');
    const next = html.includes(FONT_HEAD_MARKER)
      ? html.replace(FONT_HEAD_MARKER, markup)
      : html.replace('</head>', `${markup}</head>`);
    if (next === html) continue;
    await fs.writeFile(file, next);
    pages += 1;
  }
  return pages;
}
