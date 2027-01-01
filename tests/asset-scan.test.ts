import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanAssetFiles } from '../src/lib/site-files';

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
});
