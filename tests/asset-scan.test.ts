import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanAssetFiles } from '../src/lib/site-files';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

let root = '';

afterEach(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true });
    root = '';
  }
});

describe('scanAssetFiles', () => {
  it('skips underscore-prefixed files and directories', async () => {
    root = await mkdtemp(join(tmpdir(), 'club-site-asset-scan-'));
    const assets = join(root, 'src/clubs/robotics/content/assets');
    await mkdir(join(assets, 'entries/_secret'), { recursive: true });
    await mkdir(join(assets, 'entries/open-day'), { recursive: true });
    await mkdir(join(assets, 'shared'), { recursive: true });
    await writeFile(join(assets, 'entries/_secret/x.png'), 'x');
    await writeFile(join(assets, 'entries/open-day/_hidden.png'), 'x');
    await writeFile(join(assets, 'shared/_draft.png'), 'x');
    await writeFile(join(assets, 'shared/ok.png'), 'x');

    const files = await scanAssetFiles(root);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({
      key: 'club:robotics/ok.png',
      scope: 'club',
      club: 'robotics',
      logical: 'ok.png',
      filePath: 'src/clubs/robotics/content/assets/shared/ok.png',
    });
  });

  it('scans only the real site tree, never the test-only club fixtures', async () => {
    const files = await scanAssetFiles(repoRoot);
    expect(files.length).toBeGreaterThan(0);
    expect(files.some((file) => file.filePath.startsWith('tests/fixtures/'))).toBe(false);
    expect(files.some((file) => file.scope !== 'site')).toBe(false);
    expect(files.every((file) => file.filePath.startsWith('src/site/'))).toBe(true);
  });
});
