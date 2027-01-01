import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  findOversizedFiles,
  formatOversizedMessage,
  MAX_STAGED_FILE_BYTES,
} from '../scripts/check-staged-size';

const MiB = 1024 * 1024;

describe('pre-commit file size policy', () => {
  it('rejects files at or above the repository size limit', () => {
    const files = [
      { path: 'assets/within-limit.webp', size: MAX_STAGED_FILE_BYTES - 1 },
      { path: 'assets/at-limit.webp', size: MAX_STAGED_FILE_BYTES },
      { path: 'assets/over-limit.webm', size: MAX_STAGED_FILE_BYTES + 1 },
    ];

    expect(findOversizedFiles(files)).toEqual(files.slice(1));
  });

  it('reports oversized files and the platform limits', () => {
    const message = formatOversizedMessage([{ path: 'assets/huge.webm', size: 26 * MiB }]);

    expect(message).toContain('提交被拒绝');
    expect(message).toContain('assets/huge.webm');
    expect(message).toContain('26.00 MiB');
    expect(message).toContain('Cloudflare Workers');
    expect(message).toContain('GitHub Pages');
    expect(message).toContain('.gitallowed');
  });

  it('keeps every tracked repository file below the limit', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
    const files = tracked.map((filePath) => ({
      path: filePath,
      size: statSync(filePath).size,
    }));

    expect(files.length).toBeGreaterThan(0);
    expect(findOversizedFiles(files)).toEqual([]);
  });
});
