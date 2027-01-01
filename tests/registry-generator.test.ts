import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRegistry } from '../src/lib/registry-generator';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const roots: string[] = [];

async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'club-registry-'));
  await cp(join(repoRoot, 'src'), join(root, 'src'), { recursive: true });
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('generateRegistry', () => {
  it('writes the registry and is idempotent', async () => {
    const root = await makeRoot();
    const first = await generateRegistry(root);
    expect(first.generatedPath).toBe(join(root, 'src/generated/registry.ts'));
    expect(first.changed).toBe(false);
    const output = await readFile(first.generatedPath, 'utf8');
    expect(output).toContain('club_workshop');
    expect(output).toContain('club_workshop_index');
    expect((await generateRegistry(root)).changed).toBe(false);
  });

  it('rejects a missing required template', async () => {
    const root = await makeRoot();
    await rm(join(root, 'src/site/templates/club_workshop.astro'));
    await expect(generateRegistry(root)).rejects.toThrow('缺少全站模板');
  });

  it('rejects a club override of a site-only template', async () => {
    const root = await makeRoot();
    await writeFile(join(root, 'src/clubs/robotics/templates/index.astro'), '<div />');
    await expect(generateRegistry(root)).rejects.toThrow('不能覆盖站点模板');
  });

  it('rejects a site component without a props contract', async () => {
    const root = await makeRoot();
    await writeFile(join(root, 'src/site/components/Extra.astro'), '<div />');
    await expect(generateRegistry(root)).rejects.toThrow('没有 props 契约');
  });
});
