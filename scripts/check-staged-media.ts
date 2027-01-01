#!/usr/bin/env tsx
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');

// Raw/inefficient raster and video formats. The allowlist decides which of
// these may be committed; text and code files are never part of this policy.
const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'jfif',
  'gif',
  'webp',
  'avif',
  'svg',
  'bmp',
  'tif',
  'tiff',
  'heic',
  'heif',
  'ico',
  'icns',
  'apng',
  'jxl',
  'psd',
  'ai',
  'eps',
]);
const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'm4v',
  'mov',
  'avi',
  'mkv',
  'webm',
  'wmv',
  'flv',
  'mpeg',
  'mpg',
  'ogv',
  '3gp',
]);
const MEDIA_EXTENSIONS = new Set([...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]);

export type AllowlistRules = {
  extensions: Set<string>;
  paths: Set<string>;
};

function extensionOf(filePath: string): string {
  return path.posix.extname(filePath).toLowerCase();
}

export function parseAllowlist(text: string): AllowlistRules {
  const extensions = new Set<string>();
  const paths = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('.') && !line.includes('/') && !line.includes('\\')) {
      extensions.add(line.toLowerCase());
    } else {
      paths.add(line.replace(/^\.\//, ''));
    }
  }

  return { extensions, paths };
}

export function isMediaFile(filePath: string): boolean {
  return MEDIA_EXTENSIONS.has(extensionOf(filePath).slice(1));
}

export function isAllowedMedia(filePath: string, rules: AllowlistRules): boolean {
  if (!isMediaFile(filePath)) return true;
  if (rules.extensions.has(extensionOf(filePath))) return true;
  return rules.paths.has(filePath);
}

export function findBlockedMedia(files: string[], rules: AllowlistRules): string[] {
  return files.filter((file) => !isAllowedMedia(file, rules));
}

function quoteForShell(value: string): string {
  if (/^[\w./@%+=:,~-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function transcodeSuggestion(filePath: string): string | undefined {
  const extension = path.posix.extname(filePath).toLowerCase();
  const stem = filePath.slice(0, -extension.length);

  if (IMAGE_EXTENSIONS.has(extension.slice(1))) {
    return `    magick ${quoteForShell(filePath)} -quality 82 ${quoteForShell(`${stem}.webp`)}`;
  }

  if (VIDEO_EXTENSIONS.has(extension.slice(1))) {
    return `    ffmpeg -i ${quoteForShell(filePath)} -c:v libvpx-vp9 -b:v 0 -crf 32 -c:a libopus -b:a 96k ${quoteForShell(`${stem}.webm`)}`;
  }

  return undefined;
}

export function formatBlockedMessage(files: string[], rules: AllowlistRules): string {
  const extensions = [...rules.extensions].sort().join('、');
  const suggestions = files
    .map((file) => transcodeSuggestion(file))
    .filter((suggestion): suggestion is string => Boolean(suggestion));

  const lines = [
    '',
    '✖ 提交被拒绝：以下媒体文件不允许直接提交：',
    '',
    ...files.map((file) => `  - ${file}`),
    '',
    `允许直接提交的媒体扩展名：${extensions || '（未配置）'}；以及 .gitallowed 中列出的现有例外文件。`,
    '请先转码，再删除或替换原文件及页面引用，并重新 git add：',
  ];

  if (suggestions.length > 0) {
    lines.push('', '可按需使用以下命令：', ...suggestions);
  }

  lines.push(
    '',
    '确需保留原文件（例如结构契约或现有夹具要求）时，请把精确路径加入 .gitallowed，',
    '并在提交说明中写明原因；不要使用 --no-verify 绕过检查。',
    '',
  );

  return lines.join('\n');
}

function getStagedFiles(cwd: string): string[] {
  const output = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'],
    { cwd, encoding: 'utf8' },
  );
  return output.split('\0').filter(Boolean);
}

function main(): void {
  const stagedFiles = getStagedFiles(REPO_ROOT);
  if (stagedFiles.length === 0) return;

  const stagedMedia = stagedFiles.filter(isMediaFile);
  if (stagedMedia.length === 0) return;

  let allowlist: string;
  try {
    // Prefer the version that is actually part of this commit.
    allowlist = execFileSync('git', ['show', ':.gitallowed'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
  } catch {
    // Bootstrap case: .gitallowed is not tracked yet.
    allowlist = readFileSync(path.join(REPO_ROOT, '.gitallowed'), 'utf8');
  }
  const rules = parseAllowlist(allowlist);
  const blocked = findBlockedMedia(stagedMedia, rules);
  if (blocked.length === 0) return;

  console.error(formatBlockedMessage(blocked, rules));
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  try {
    main();
  } catch (error) {
    console.error(`媒体检查失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
