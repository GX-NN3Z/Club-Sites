import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  // `not_found` is a required site template. Keep this fixture self-contained
  // even if the repository template has not landed yet: generation only needs
  // a file to exist, the real template is exercised by the build tests.
  const notFound = join(root, 'src/site/templates/not_found.astro');
  try {
    await readFile(notFound, 'utf8');
  } catch {
    await writeFile(notFound, '<div />', 'utf8');
  }
  return root;
}

async function addClubFiles(
  root: string,
  club: string,
  options: { template?: string; component?: string },
): Promise<void> {
  if (options.template) {
    await mkdir(join(root, 'src/clubs', club, 'templates'), { recursive: true });
    await writeFile(
      join(root, 'src/clubs', club, 'templates', `${options.template}.astro`),
      '<div />',
    );
  }
  if (options.component) {
    await mkdir(join(root, 'src/clubs', club, 'components'), { recursive: true });
    await writeFile(
      join(root, 'src/clubs', club, 'components', `${options.component}.astro`),
      '<div />',
    );
  }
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
    expect(output).toContain('"clubs":');
    expect(output).toContain('not_found');
    expect((await generateRegistry(root)).changed).toBe(false);
  });

  it('generates a TemplateContracts check for not_found', async () => {
    const root = await makeRoot();
    const result = await generateRegistry(root);
    const output = await readFile(result.generatedPath, 'utf8');
    expect(output).toContain("from '../site/templates/not_found.astro'");
    expect(output).toContain('TemplateContracts["not_found"]');
    expect(output).toContain('"not_found":');
  });

  it('rejects a missing required template', async () => {
    const root = await makeRoot();
    await rm(join(root, 'src/site/templates/club_workshop.astro'));
    await expect(generateRegistry(root)).rejects.toThrow('缺少全站模板');
  });

  it('rejects a missing not_found template', async () => {
    const root = await makeRoot();
    await rm(join(root, 'src/site/templates/not_found.astro'));
    await expect(generateRegistry(root)).rejects.toThrow('not_found.astro');
  });

  it('rejects a club override of the not_found template', async () => {
    const root = await makeRoot();
    await addClubFiles(root, 'robotics', { template: 'not_found' });
    await expect(generateRegistry(root)).rejects.toThrow('不能覆盖站点模板');
  });

  it('rejects a club override of a site-only template', async () => {
    const root = await makeRoot();
    await mkdir(join(root, 'src/clubs/robotics/templates'), { recursive: true });
    await writeFile(join(root, 'src/clubs/robotics/templates/index.astro'), '<div />');
    await expect(generateRegistry(root)).rejects.toThrow('不能覆盖站点模板');
  });

  it('rejects a club override of the clubs list template', async () => {
    const root = await makeRoot();
    await addClubFiles(root, 'robotics', { template: 'clubs' });
    await expect(generateRegistry(root)).rejects.toThrow('不能覆盖站点模板');
  });

  it('rejects a site component without a props contract', async () => {
    const root = await makeRoot();
    await writeFile(join(root, 'src/site/components/Extra.astro'), '<div />');
    await expect(generateRegistry(root)).rejects.toThrow('没有 props 契约');
  });

  it('rejects a site template without a contract instead of writing a broken registry', async () => {
    const root = await makeRoot();
    await writeFile(join(root, 'src/site/templates/helper.astro'), '<div />');
    await expect(generateRegistry(root)).rejects.toThrow('存在没有契约的站点模板: helper.astro');
  });

  it('generates unique identifiers when Unicode or punctuated clubs override the same template/component', async () => {
    const root = await makeRoot();
    const clubs = ['机器人', '摄影社', 'a-b', 'a_b'];
    for (const club of clubs) {
      await addClubFiles(root, club, { template: 'club_activity', component: 'Badge' });
    }

    const result = await generateRegistry(root);
    const output = await readFile(result.generatedPath, 'utf8');
    const imports = [...output.matchAll(/^import ([A-Za-z0-9_]+) from '([^']+)';$/gm)].map(
      (match) => ({ ident: match[1], path: match[2] }),
    );
    const idents = imports.map((item) => item.ident);
    // No duplicate import identifiers anywhere in the generated file.
    expect(new Set(idents).size).toBe(idents.length);

    const byPath = new Map(imports.map((item) => [item.path, item.ident]));
    for (const club of clubs) {
      const templateIdent = byPath.get(`../clubs/${club}/templates/club_activity.astro`);
      const componentIdent = byPath.get(`../clubs/${club}/components/Badge.astro`);
      expect(templateIdent, `${club} template import`).toBeDefined();
      expect(componentIdent, `${club} component import`).toBeDefined();
      expect(templateIdent).not.toBe(componentIdent);

      // The same identifier is used by the import, contract assertion and map.
      expect(output).toContain(
        `export type _check_${templateIdent} = Assert<Compatible<ComponentProps<typeof ${templateIdent}>, TemplateContracts["club_activity"]>>;`,
      );
      expect(output).toContain(`"club_activity": ${templateIdent},`);
      expect(output).toContain(
        `export type _check_${componentIdent} = Assert<Compatible<ComponentProps<typeof ${componentIdent}>, ComponentResolvedContracts["Badge"]>>;`,
      );
      expect(output).toContain(`"Badge": ${componentIdent},`);
    }
    // Both colliding clubs keep their own import.
    for (const club of ['机器人', '摄影社', 'a-b', 'a_b']) {
      expect(
        imports.filter((item) => item.path === `../clubs/${club}/templates/club_activity.astro`),
      ).toHaveLength(1);
      expect(
        imports.filter((item) => item.path === `../clubs/${club}/components/Badge.astro`),
      ).toHaveLength(1);
    }
    // Deterministic, idempotent output.
    expect((await generateRegistry(root)).changed).toBe(false);
  });
});
