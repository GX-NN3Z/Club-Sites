#!/usr/bin/env tsx
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');

/** Files at or above this size are rejected before commit. */
export const MAX_STAGED_FILE_BYTES = 25 * 1024 * 1024;

export type StagedFileSize = {
  path: string;
  size: number;
};

export function findOversizedFiles(
  files: StagedFileSize[],
  maxBytes = MAX_STAGED_FILE_BYTES,
): StagedFileSize[] {
  return files.filter((file) => file.size >= maxBytes);
}

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function formatOversizedMessage(files: StagedFileSize[]): string {
  return [
    '',
    '✖ 提交被拒绝：以下暂存文件达到或超过仓库单文件上限：',
    '',
    ...files.map((file) => `  - ${file.path}（${formatMiB(file.size)}）`),
    '',
    `上限：25 MiB（${MAX_STAGED_FILE_BYTES} 字节）；用于满足 Cloudflare Workers 与 GitHub Pages 的部署限制。`,
    '请先压缩、转码或把大文件移到外部存储，然后从仓库移除并重新 git add。',
    '.gitallowed 只豁免媒体格式，不豁免本文件大小限制。',
    '不要使用 --no-verify 绕过检查。',
    '',
  ].join('\n');
}

function getStagedPaths(cwd: string): string[] {
  const output = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'],
    { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return output.split('\0').filter(Boolean);
}

function getStagedFileSizes(cwd: string, stagedPaths: string[]): StagedFileSize[] {
  const wanted = new Set(stagedPaths);
  // Reading the index (not the worktree) measures the bytes that the commit
  // would actually contain, including partially staged files.
  const index = execFileSync('git', ['ls-files', '-s', '-z'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const entries: Array<{ path: string; oid: string }> = [];

  for (const record of index.split('\0')) {
    if (!record) continue;
    const tab = record.indexOf('\t');
    if (tab === -1) continue;

    const [mode, oid, stage] = record.slice(0, tab).split(' ');
    const filePath = record.slice(tab + 1);
    if (stage !== '0' || mode === '160000' || !wanted.has(filePath)) continue;
    entries.push({ path: filePath, oid });
  }

  if (entries.length === 0) return [];

  const uniqueOids = [...new Set(entries.map((entry) => entry.oid))];
  const batch = execFileSync(
    'git',
    ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'],
    {
      cwd,
      encoding: 'utf8',
      input: `${uniqueOids.join('\n')}\n`,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const sizes = new Map<string, number>();
  for (const line of batch.split('\n')) {
    if (!line) continue;
    const [oid, type, size] = line.split(' ');
    if (type === 'blob') sizes.set(oid, Number(size));
  }

  return entries.map((entry) => {
    const size = sizes.get(entry.oid);
    if (size === undefined) throw new Error(`无法读取暂存文件大小：${entry.path}`);
    return { path: entry.path, size };
  });
}

function main(): void {
  const stagedPaths = getStagedPaths(REPO_ROOT);
  if (stagedPaths.length === 0) return;

  const oversized = findOversizedFiles(getStagedFileSizes(REPO_ROOT, stagedPaths));
  if (oversized.length === 0) return;

  console.error(formatOversizedMessage(oversized));
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH) {
  try {
    main();
  } catch (error) {
    console.error(`文件大小检查失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
