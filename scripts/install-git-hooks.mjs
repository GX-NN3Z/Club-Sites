#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hooksPath = '.githooks';

const workTree = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
  cwd: root,
  encoding: 'utf8',
});
if (workTree.status !== 0 || workTree.stdout.trim() !== 'true') {
  console.warn('[git-hooks] 当前目录不是 Git 工作区，跳过钩子配置。');
  process.exit(0);
}

const preCommit = path.join(root, hooksPath, 'pre-commit');
if (existsSync(preCommit)) {
  try {
    chmodSync(preCommit, 0o755);
  } catch {
    console.warn(`[git-hooks] 无法设置 ${hooksPath}/pre-commit 的可执行权限，请手动确认。`);
  }
} else {
  console.error(`[git-hooks] 找不到 ${hooksPath}/pre-commit。`);
  process.exit(1);
}

const configured = spawnSync('git', ['config', 'core.hooksPath', hooksPath], {
  cwd: root,
  stdio: 'inherit',
});
if (configured.status !== 0) {
  console.error('[git-hooks] 设置 core.hooksPath 失败。');
  process.exit(configured.status ?? 1);
}

console.log(`[git-hooks] 已启用 ${hooksPath}/pre-commit（core.hooksPath=${hooksPath}）。`);
