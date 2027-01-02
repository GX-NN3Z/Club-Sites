import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ENTRY_TYPES, TYPE_KEYS } from '../schemas/content-types';
import { componentNames } from '../schemas/component-props';

export type GenerateRegistryResult = {
  generatedPath: string;
  changed: boolean;
  clubLocalComponents: Record<string, string[]>;
};

function sanitize(value: string): string {
  return value.replace(/[^A-Za-z0-9_]/g, '_');
}

/**
 * Allocate identifiers that are unique within one generated file. Sanitizing
 * non-ASCII club slugs or names such as `a-b`/`a_b` maps different sources to
 * the same base, so colliding bases get a deterministic `_2`, `_3`, ... suffix.
 * Scan order is sorted, so the assignment is stable and regeneration is
 * idempotent.
 */
function createIdentAllocator(): (base: string) => string {
  const used = new Set<string>();
  return (base: string) => {
    let ident = base;
    let suffix = 2;
    while (used.has(ident)) {
      ident = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(ident);
    return ident;
  };
}

async function listAstroFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter(
        (entry) => entry.isFile() && entry.name.endsWith('.astro') && !entry.name.startsWith('_'),
      )
      .map((entry) => entry.name.slice(0, -'.astro'.length))
      .sort();
  } catch {
    return [];
  }
}

async function listClubDirs(root: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(path.join(root, 'src/clubs'), { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/**
 * Scan the source tree and write the typed registry. Used by the CLI script,
 * the Astro integration hook (so every astro command sees a fresh registry),
 * and the generator tests. The file is only rewritten when its content changes
 * so dev servers do not restart on identical output.
 */
export async function generateRegistry(root = process.cwd()): Promise<GenerateRegistryResult> {
  const generatedPath = path.join(root, 'src/generated/registry.ts');

  const siteTemplates = await listAstroFiles(path.join(root, 'src/site/templates'));
  const siteComponents = await listAstroFiles(path.join(root, 'src/site/components'));
  const clubs = await listClubDirs(root);

  const requiredSiteTemplates = [
    'index',
    'about',
    'clubs',
    'not_found',
    'club_index',
    'club_about',
    ...TYPE_KEYS.flatMap((type) => [
      ENTRY_TYPES[type].detailTemplate,
      ENTRY_TYPES[type].listTemplate,
    ]),
  ].sort();

  const missingTemplates = requiredSiteTemplates.filter((name) => !siteTemplates.includes(name));
  if (missingTemplates.length > 0) {
    throw new Error(`缺少全站模板: ${missingTemplates.map((name) => `${name}.astro`).join(', ')}`);
  }

  const extraTemplates = siteTemplates.filter((name) => !requiredSiteTemplates.includes(name));
  if (extraTemplates.length > 0) {
    throw new Error(
      `存在没有契约的站点模板: ${extraTemplates.map((name) => `${name}.astro`).join(', ')}`,
    );
  }

  const missingComponents = componentNames.filter((name) => !siteComponents.includes(name));
  if (missingComponents.length > 0) {
    throw new Error(`缺少全站组件: ${missingComponents.map((name) => `${name}.astro`).join(', ')}`);
  }

  const extraComponents = siteComponents.filter(
    (name) => !(componentNames as string[]).includes(name),
  );
  if (extraComponents.length > 0) {
    throw new Error(
      `全站组件没有 props 契约: ${extraComponents.map((name) => `${name}.astro`).join(', ')}`,
    );
  }

  const clubTemplates: Record<string, string[]> = {};
  const clubOverrides: Record<string, string[]> = {};
  const clubLocalComponents: Record<string, string[]> = {};

  for (const club of clubs) {
    const templates = await listAstroFiles(path.join(root, 'src/clubs', club, 'templates'));
    const sitePages = templates.filter(
      (name) => name === 'index' || name === 'about' || name === 'clubs' || name === 'not_found',
    );
    if (sitePages.length > 0) {
      throw new Error(
        `社团 ${club} 不能覆盖站点模板: ${sitePages.map((name) => `${name}.astro`).join(', ')}`,
      );
    }
    const unknown = templates.filter((name) => !requiredSiteTemplates.includes(name));
    if (unknown.length > 0) {
      throw new Error(
        `社团 ${club} 有未知模板: ${unknown.map((name) => `${name}.astro`).join(', ')}`,
      );
    }
    if (templates.length > 0) clubTemplates[club] = templates;

    const components = await listAstroFiles(path.join(root, 'src/clubs', club, 'components'));
    const overrides = components.filter((name) => (componentNames as string[]).includes(name));
    const locals = components.filter((name) => !(componentNames as string[]).includes(name));
    if (overrides.length > 0) clubOverrides[club] = overrides;
    if (locals.length > 0) clubLocalComponents[club] = locals;
  }

  const lines: string[] = [];
  lines.push('// Generated by scripts/generate-registry.ts. Do not edit by hand.');
  lines.push("import type { ComponentProps } from 'astro/types';");
  lines.push("import type { TemplateContracts } from '../schemas/template-props';");
  lines.push("import type { ComponentResolvedContracts } from '../schemas/component-props';");
  lines.push("import type { Assert, Compatible } from '../schemas/contract-check';");
  lines.push('');

  const templateImports: string[] = [];
  const siteTemplateImports: string[] = [];
  const componentImports: string[] = [];
  const clubTemplateImports: string[] = [];
  const clubComponentImports: string[] = [];
  const allocIdent = createIdentAllocator();
  const siteTemplateIdents = new Map<string, string>();
  const siteComponentIdents = new Map<string, string>();
  const clubTemplateIdents: Record<string, Record<string, string>> = {};
  const clubComponentIdents: Record<string, Record<string, string>> = {};

  for (const name of siteTemplates) {
    const ident = allocIdent(`T_${sanitize(name)}`);
    siteTemplateIdents.set(name, ident);
    siteTemplateImports.push(`import ${ident} from '../site/templates/${name}.astro';`);
    templateImports.push(
      `export type _check_${ident} = Assert<Compatible<ComponentProps<typeof ${ident}>, TemplateContracts[${JSON.stringify(name)}]>>;`,
    );
  }

  for (const name of siteComponents) {
    const ident = allocIdent(`C_${sanitize(name)}`);
    siteComponentIdents.set(name, ident);
    componentImports.push(`import ${ident} from '../site/components/${name}.astro';`);
    templateImports.push(
      `export type _check_${ident} = Assert<Compatible<ComponentProps<typeof ${ident}>, ComponentResolvedContracts[${JSON.stringify(name)}]>>;`,
    );
  }

  for (const club of clubs) {
    clubTemplateIdents[club] = {};
    for (const name of clubTemplates[club] ?? []) {
      const ident = allocIdent(`CT_${sanitize(club)}_${sanitize(name)}`);
      clubTemplateIdents[club][name] = ident;
      clubTemplateImports.push(`import ${ident} from '../clubs/${club}/templates/${name}.astro';`);
      templateImports.push(
        `export type _check_${ident} = Assert<Compatible<ComponentProps<typeof ${ident}>, TemplateContracts[${JSON.stringify(name)}]>>;`,
      );
    }
    clubComponentIdents[club] = {};
    for (const name of clubOverrides[club] ?? []) {
      const ident = allocIdent(`CC_${sanitize(club)}_${sanitize(name)}`);
      clubComponentIdents[club][name] = ident;
      clubComponentImports.push(
        `import ${ident} from '../clubs/${club}/components/${name}.astro';`,
      );
      templateImports.push(
        `export type _check_${ident} = Assert<Compatible<ComponentProps<typeof ${ident}>, ComponentResolvedContracts[${JSON.stringify(name)}]>>;`,
      );
    }
  }

  lines.push(...siteTemplateImports);
  lines.push(...componentImports);
  lines.push(...clubTemplateImports);
  lines.push(...clubComponentImports);
  lines.push('');
  lines.push(...templateImports);
  lines.push('');

  lines.push('export const siteTemplates = {');
  for (const name of siteTemplates) {
    lines.push(`  ${JSON.stringify(name)}: ${siteTemplateIdents.get(name)},`);
  }
  lines.push('} as const;');
  lines.push('');

  lines.push('export const clubTemplates = {');
  for (const club of clubs) {
    const names = clubTemplates[club] ?? [];
    if (names.length === 0) continue;
    lines.push(`  ${JSON.stringify(club)}: {`);
    for (const name of names) {
      lines.push(`    ${JSON.stringify(name)}: ${clubTemplateIdents[club][name]},`);
    }
    lines.push('  },');
  }
  lines.push('} as const;');
  lines.push('');

  lines.push('export const siteComponents = {');
  for (const name of siteComponents) {
    lines.push(`  ${JSON.stringify(name)}: ${siteComponentIdents.get(name)},`);
  }
  lines.push('} as const;');
  lines.push('');

  lines.push('export const clubComponents = {');
  for (const club of clubs) {
    const names = clubOverrides[club] ?? [];
    if (names.length === 0) continue;
    lines.push(`  ${JSON.stringify(club)}: {`);
    for (const name of names) {
      lines.push(`    ${JSON.stringify(name)}: ${clubComponentIdents[club][name]},`);
    }
    lines.push('  },');
  }
  lines.push('} as const;');
  lines.push('');
  lines.push(
    'export const registry = { siteTemplates, clubTemplates, siteComponents, clubComponents };',
  );
  lines.push('');

  const output = lines.join('\n');
  const previous = await fs.readFile(generatedPath, 'utf8').catch(() => undefined);
  const changed = previous !== output;
  if (changed) {
    await fs.mkdir(path.dirname(generatedPath), { recursive: true });
    await fs.writeFile(generatedPath, output, 'utf8');
  }

  return { generatedPath, changed, clubLocalComponents };
}
