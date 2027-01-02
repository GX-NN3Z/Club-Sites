import path from 'node:path';
import {
  ENTRY_TYPES,
  TYPE_KEYS,
  typeHasBody,
  typeRegistryIssues,
  type EntryType,
} from '../schemas/content-types';
import {
  IMAGE_EXTENSIONS,
  MAX_IMAGE_BYTES,
  fileRefSchema,
  imageRefSchema,
  type AssetIndex,
  type AssetRecord,
  type FileRef,
  type ImageRef,
} from '../schemas/assets';
import { entrySchema, isTimedEntry, type Entry } from '../schemas/entries';
import { clubMetaSchema, type ClubMeta } from '../schemas/club-meta';
import { siteMetaSchema, type SiteMeta } from '../schemas/site-meta';
import { typeMetaSchema, typesMetaSchema, type TypeMeta } from '../schemas/type-meta';
import {
  SITE_PAGE_NAMES,
  sitePageSchema,
  type SitePage,
  type SitePageName,
} from '../schemas/site-pages';
import { clubPageSchema, type ClubPage } from '../schemas/club-pages';
import { componentNames } from '../schemas/component-props';
import { assertSlug, assertTypeRegistryEntry, isReservedClubSlug } from './path-policy';
import {
  AssetResolutionError,
  CLUB_BANNER_NAME,
  CLUB_DEFAULT_COVER_NAME,
  CLUB_LOGO_NAME,
  SITE_ICON_NAME,
  clubMemberAvatarPattern,
  isStructuralAsset,
  locateFileRef,
  locateImageRef,
} from './asset-resolver';
import { resolveLinkTarget, resolveNavTarget, type LinkOwnerModel } from './link-resolver';
import { validateMdx } from './mdx-validate';
import { parseDurationMinutes, parseSiteDateTime, isValidTimeZone } from './time';
import { createPathPolicy } from './path-policy';
import type { Diagnostic } from './diagnostics';
import { SiteValidationError } from './diagnostics';
import { canonicalContentPath, type RawContent, type RawSiteInput } from './site-files';
import type { LinkTarget } from '../schemas/links';

export type ClubRecord = {
  slug: string;
  meta: ClubMeta;
  logo?: ImageRef;
  banner?: ImageRef;
  defaultCover?: ImageRef;
};

export type EntryRecord = {
  id: string;
  slug: string;
  club: string;
  type: EntryType;
  filePath: string;
  data: Entry;
  mdxImages: ImageRef[];
  mdxLinks: LinkTarget[];
  example?: boolean;
  contentEntry?: unknown;
};

export type SitePageRecord = {
  page: SitePageName;
  filePath: string;
  data: SitePage;
  hasBody: boolean;
  mdxImages: ImageRef[];
  mdxLinks: LinkTarget[];
  example?: boolean;
  contentEntry?: unknown;
};

export type ClubPageRecord = {
  page: 'about';
  club: string;
  filePath: string;
  data: ClubPage;
  mdxImages: ImageRef[];
  mdxLinks: LinkTarget[];
  example?: boolean;
  contentEntry?: unknown;
};

export type RouteSpec =
  | { kind: 'site'; page: SitePageName; template: SitePageName; pathSegments: string[] }
  | { kind: 'not-found'; template: 'not_found'; pathSegments: string[] }
  | {
      kind: 'club';
      club: string;
      page: 'index' | 'about';
      template: 'club_index' | 'club_about';
      pathSegments: string[];
    }
  | {
      kind: 'type-list';
      club: string;
      type: EntryType;
      template: string;
      pathSegments: string[];
    }
  | {
      kind: 'entry';
      club: string;
      type: EntryType;
      id: string;
      template: string;
      pathSegments: string[];
    };

export type SiteModel = {
  root: string;
  site: SiteMeta;
  siteIcon?: ImageRef;
  types: Record<EntryType, TypeMeta>;
  clubs: ClubRecord[];
  entries: EntryRecord[];
  pages: SitePageRecord[];
  clubPages: ClubPageRecord[];
  assets: AssetIndex;
  routes: RouteSpec[];
  templateFiles: RawSiteInput['templateFiles'];
  componentFiles: RawSiteInput['componentFiles'];
};

export type SiteAnalysis = {
  model: SiteModel;
  diagnostics: Diagnostic[];
};

const ENTRY_PATH = /^src\/clubs\/([^/]+)\/content\/entries\/([^/]+)\/([^/]+)\.(md|mdx|ya?ml)$/;
export const SITE_PAGE_PATH = /^src\/site\/content\/pages\/(index|about|clubs)\.(md|mdx)$/;
export const CLUB_PAGE_PATH = /^src\/clubs\/([^/]+)\/content\/pages\/about\.(md|mdx)$/;
const FALLBACK_SITE: SiteMeta = {
  name: 'Site',
  description: 'Site',
  timezone: 'Asia/Shanghai',
  nav: [],
  externalImageHosts: [],
};

function fallbackTypeMeta(type: EntryType): TypeMeta {
  return { label: type, pluralLabel: type };
}

function fallbackClubMeta(slug: string): ClubMeta {
  return { name: slug, intro: slug, nav: [], members: [], links: [] };
}

function relPath(root: string, filePath: string): string {
  const normalized = filePath.split(path.sep).join('/');
  if (!path.isAbsolute(filePath)) return normalized.replace(/^\.\//, '');
  return path.relative(root, filePath).split(path.sep).join('/');
}

function addZodIssues(diagnostics: Diagnostic[], error: any, file: string, prefix = ''): void {
  for (const issue of error.issues ?? []) {
    const pathParts = issue.path ?? [];
    // strictObject reports unknown keys as one `unrecognized_keys` issue with
    // an empty path. Emit one diagnostic per key (keeping any parent path) so
    // `field` is the actual author field, never a pseudo-nested `a.b`.
    const keys =
      issue.code === 'unrecognized_keys' && Array.isArray(issue.keys) ? issue.keys : [undefined];
    for (const key of keys) {
      const field = [prefix, ...pathParts, key]
        .filter((part) => part !== undefined && part !== '')
        .join('.');
      diagnostics.push({
        severity: 'error',
        code: 'SCHEMA',
        message: issue.message,
        file,
        field: field || undefined,
      });
    }
  }
}

function addError(
  diagnostics: Diagnostic[],
  code: string,
  message: string,
  args: Omit<Diagnostic, 'severity' | 'code' | 'message'> = {},
): void {
  diagnostics.push({ severity: 'error', code, message, ...args });
}

function addWarning(
  diagnostics: Diagnostic[],
  code: string,
  message: string,
  args: Omit<Diagnostic, 'severity' | 'code' | 'message'> = {},
): void {
  diagnostics.push({ severity: 'warning', code, message, ...args });
}

function findAsset(
  index: AssetIndex,
  club: string,
  predicate: (logical: string) => boolean,
): AssetRecord | undefined {
  return index.files.find(
    (record) => record.scope === 'club' && record.club === club && predicate(record.logical),
  );
}

function findMemberAvatar(
  index: AssetIndex,
  club: string,
  memberId: string,
): AssetRecord | undefined {
  const pattern = clubMemberAvatarPattern(memberId);
  return index.files.find(
    (record) => record.scope === 'club' && record.club === club && pattern.test(record.logical),
  );
}

function structuralImage(
  record: AssetRecord | undefined,
  srcPrefix: 'club' | 'site',
  alt: string,
): ImageRef | undefined {
  if (!record) return undefined;
  return {
    src: `${srcPrefix}:${record.logical}`,
    alt,
  };
}

function collectImageRefs(
  value: unknown,
  base: string,
  out: { ref: ImageRef; field: string }[],
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectImageRefs(item, base ? `${base}[${index}]` : `[${index}]`, out);
    });
    return;
  }
  if (typeof value !== 'object' || value === null) return;

  const image = imageRefSchema.safeParse(value);
  if (image.success) {
    out.push({ ref: image.data, field: base });
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    collectImageRefs(child, base ? `${base}.${key}` : key, out);
  }
}

function collectFileRefs(
  value: unknown,
  base: string,
  out: { ref: FileRef; field: string }[],
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectFileRefs(item, base ? `${base}[${index}]` : `[${index}]`, out);
    });
    return;
  }
  if (typeof value !== 'object' || value === null) return;

  const file = fileRefSchema.safeParse(value);
  if (file.success) {
    out.push({ ref: file.data, field: base });
    return;
  }

  for (const [key, child] of Object.entries(value)) {
    collectFileRefs(child, base ? `${base}.${key}` : key, out);
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function entryFormatFromExt(ext: string): 'mdx' | 'yaml' | undefined {
  if (ext === 'md' || ext === 'mdx') return 'mdx';
  if (ext === 'yaml' || ext === 'yml') return 'yaml';
  return undefined;
}

type ParsedEntry = {
  record: EntryRecord;
  mdxDiagnostics: Diagnostic[];
  mdxImages: ImageRef[];
  mdxLinks: LinkTarget[];
};

function analyzeEntry(
  raw: RawContent,
  root: string,
  diagnostics: Diagnostic[],
): ParsedEntry | undefined {
  const file = relPath(root, raw.filePath);
  const analysisFile = raw.analysisFilePath ?? canonicalContentPath(file);
  const match = ENTRY_PATH.exec(analysisFile);
  if (!match) {
    addError(
      diagnostics,
      'ENTRY_PATH',
      '条目文件必须位于 clubs/{club}/content/entries/{type-dir}/{id}.{md,mdx,yaml}',
      {
        file,
      },
    );
    return undefined;
  }

  const [, club, typeDir, fileId, ext] = match;
  const type = (Object.keys(ENTRY_TYPES) as EntryType[]).find(
    (key) => ENTRY_TYPES[key].dir === typeDir,
  );
  if (!type) {
    addError(diagnostics, 'ENTRY_TYPE_DIR', `未知的 type 目录 "${typeDir}"`, { file });
    return undefined;
  }

  const format = entryFormatFromExt(ext);
  if (!format || format !== ENTRY_TYPES[type].format) {
    addError(
      diagnostics,
      'ENTRY_FORMAT',
      `type "${type}" 只接受 ${ENTRY_TYPES[type].format === 'mdx' ? '.md/.mdx' : '.yaml/.yml'}，实际为 .${ext}`,
      { file },
    );
    return undefined;
  }

  if (raw.data.kind !== undefined || raw.data.page !== undefined) {
    addError(
      diagnostics,
      'ENTRY_FORBIDDEN_FIELD',
      '条目 frontmatter 不能写 kind/page；这两个字段由路径决定。',
      { file, field: raw.data.kind !== undefined ? 'kind' : 'page' },
    );
    return undefined;
  }

  if (raw.data.club !== undefined && raw.data.club !== club) {
    addError(
      diagnostics,
      'ENTRY_IDENTITY',
      `条目 club "${String(raw.data.club)}" 与路径社团 "${club}" 不一致`,
      {
        file,
        field: 'club',
      },
    );
    return undefined;
  }
  if (raw.data.type !== undefined && raw.data.type !== type) {
    addError(
      diagnostics,
      'ENTRY_IDENTITY',
      `条目 type "${String(raw.data.type)}" 与路径 type "${type}" 不一致`,
      {
        file,
        field: 'type',
      },
    );
    return undefined;
  }

  const data = { ...raw.data, club, type };
  const parsed = entrySchema.safeParse(data);
  if (!parsed.success) {
    addZodIssues(diagnostics, parsed.error, file);
    return undefined;
  }

  let id: string;
  let normalizedFileId: string;
  try {
    // The file name is the stable entry id (including case), so it matches the
    // private asset directory. The URL segment uses the normalized slug.
    normalizedFileId = assertSlug(fileId, { label: '条目 id' });
    id = fileId;
  } catch (error) {
    addError(diagnostics, 'SLUG', (error as Error).message, { file, field: 'id' });
    return undefined;
  }

  let slug: string;
  try {
    // An explicit empty/blank slug must be an error rather than a silent
    // fallback to the file name.
    slug =
      parsed.data.slug !== undefined
        ? assertSlug(parsed.data.slug, { label: '条目 slug' })
        : normalizedFileId;
  } catch (error) {
    addError(diagnostics, 'SLUG', (error as Error).message, { file, field: 'slug' });
    return undefined;
  }

  let mdxDiagnostics: Diagnostic[] = [];
  let mdxImages: ImageRef[] = [];
  let mdxLinks: LinkTarget[] = [];

  if (typeHasBody(type)) {
    const result = validateMdx(raw.body ?? '', {
      filePath: file,
      mdx: ext === 'mdx',
    });
    mdxDiagnostics = result.diagnostics;
    mdxImages = result.images;
    mdxLinks = result.links;
    diagnostics.push(...mdxDiagnostics);
  }

  return {
    record: {
      id,
      slug,
      club,
      type,
      filePath: file,
      data: parsed.data,
      mdxImages,
      mdxLinks,
      example: raw.example,
      contentEntry: raw.contentEntry,
    },
    mdxDiagnostics,
    mdxImages,
    mdxLinks,
  };
}

function analyzeSitePage(
  raw: RawContent,
  root: string,
  diagnostics: Diagnostic[],
): SitePageRecord | undefined {
  const file = relPath(root, raw.filePath);
  const analysisFile = raw.analysisFilePath ?? canonicalContentPath(file);
  const pageFromPath = SITE_PAGE_PATH.exec(analysisFile)?.[1];

  if (!SITE_PAGE_NAMES.includes(pageFromPath as SitePageName)) {
    addError(
      diagnostics,
      'SITE_PAGE_PATH',
      '站点页必须位于 src/site/content/pages/{index,about,clubs}.mdx',
      { file },
    );
    return undefined;
  }

  if (raw.data.kind !== undefined && raw.data.kind !== 'site-page') {
    addError(
      diagnostics,
      'SITE_PAGE_KIND',
      '站点页 frontmatter 的 kind 必须是 site-page；由路径决定',
      {
        file,
        field: 'kind',
      },
    );
    return undefined;
  }
  if (raw.data.page !== undefined && raw.data.page !== pageFromPath) {
    addError(
      diagnostics,
      'SITE_PAGE_PAGE',
      `站点页 page "${String(raw.data.page)}" 与路径 "${pageFromPath}" 不一致`,
      {
        file,
        field: 'page',
      },
    );
    return undefined;
  }
  if (raw.data.club !== undefined || raw.data.type !== undefined) {
    addError(
      diagnostics,
      'SITE_PAGE_FORBIDDEN_FIELD',
      '站点页 frontmatter 不能写 club/type；它们由路径决定。',
      {
        file,
        field: raw.data.club !== undefined ? 'club' : 'type',
      },
    );
    return undefined;
  }

  const page = pageFromPath as SitePageName;
  const parsed = sitePageSchema.safeParse({ ...raw.data, kind: 'site-page', page });
  if (!parsed.success) {
    addZodIssues(diagnostics, parsed.error, file);
    return undefined;
  }

  // `slug` does not change site page routes (`/`, `/about` and `/clubs` are
  // fixed), but an explicit slug still has to be a valid slug.
  if (parsed.data.slug !== undefined) {
    try {
      assertSlug(parsed.data.slug, { label: '站点页 slug' });
    } catch (error) {
      addError(diagnostics, 'SLUG', (error as Error).message, { file, field: 'slug' });
      return undefined;
    }
  }

  const mdx = validateMdx(raw.body ?? '', {
    filePath: file,
    mdx: file.endsWith('.mdx'),
  });
  diagnostics.push(...mdx.diagnostics);

  return {
    page,
    filePath: file,
    data: parsed.data,
    hasBody: Boolean(raw.body?.trim()),
    mdxImages: mdx.images,
    mdxLinks: mdx.links,
    example: raw.example,
    contentEntry: raw.contentEntry,
  };
}

function analyzeClubPage(
  raw: RawContent,
  root: string,
  diagnostics: Diagnostic[],
): ClubPageRecord | undefined {
  const file = relPath(root, raw.filePath);
  const analysisFile = raw.analysisFilePath ?? canonicalContentPath(file);
  const clubFromPath = CLUB_PAGE_PATH.exec(analysisFile)?.[1];

  if (!clubFromPath) {
    addError(
      diagnostics,
      'CLUB_PAGE_PATH',
      '社团页必须位于 src/clubs/{club}/content/pages/about.(md|mdx)',
      { file },
    );
    return undefined;
  }

  if (raw.data.kind !== undefined && raw.data.kind !== 'club-page') {
    addError(
      diagnostics,
      'CLUB_PAGE_KIND',
      '社团页 frontmatter 的 kind 必须是 club-page；由路径决定',
      { file, field: 'kind' },
    );
    return undefined;
  }
  if (raw.data.page !== undefined && raw.data.page !== 'about') {
    addError(
      diagnostics,
      'CLUB_PAGE_PAGE',
      `社团页 page "${String(raw.data.page)}" 与路径 "about" 不一致`,
      { file, field: 'page' },
    );
    return undefined;
  }
  if (raw.data.club !== undefined && raw.data.club !== clubFromPath) {
    addError(
      diagnostics,
      'CLUB_PAGE_IDENTITY',
      `社团页 club "${String(raw.data.club)}" 与路径社团 "${clubFromPath}" 不一致`,
      { file, field: 'club' },
    );
    return undefined;
  }
  if (raw.data.type !== undefined) {
    addError(
      diagnostics,
      'CLUB_PAGE_FORBIDDEN_FIELD',
      '社团页 frontmatter 不能写 type；社团页只属于 about。',
      { file, field: 'type' },
    );
    return undefined;
  }

  const parsed = clubPageSchema.safeParse({
    ...raw.data,
    kind: 'club-page',
    page: 'about',
    club: clubFromPath,
  });
  if (!parsed.success) {
    addZodIssues(diagnostics, parsed.error, file);
    return undefined;
  }

  if (parsed.data.slug !== undefined) {
    try {
      assertSlug(parsed.data.slug, { label: '社团页 slug' });
    } catch (error) {
      addError(diagnostics, 'SLUG', (error as Error).message, { file, field: 'slug' });
      return undefined;
    }
  }

  const mdx = validateMdx(raw.body ?? '', {
    filePath: file,
    mdx: file.endsWith('.mdx'),
  });
  diagnostics.push(...mdx.diagnostics);

  return {
    page: 'about',
    club: clubFromPath,
    filePath: file,
    data: parsed.data,
    mdxImages: mdx.images,
    mdxLinks: mdx.links,
    example: raw.example,
    contentEntry: raw.contentEntry,
  };
}

function buildRoutes(clubs: ClubRecord[], entries: EntryRecord[]): RouteSpec[] {
  const routes: RouteSpec[] = [
    { kind: 'site', page: 'index', template: 'index', pathSegments: [] },
    { kind: 'site', page: 'about', template: 'about', pathSegments: ['about'] },
    { kind: 'site', page: 'clubs', template: 'clubs', pathSegments: ['clubs'] },
    { kind: 'not-found', template: 'not_found', pathSegments: ['404'] },
  ];

  const entriesByClubType = new Map<string, EntryRecord[]>();
  for (const entry of entries) {
    if (entry.example) continue;
    const key = `${entry.club}|${entry.type}`;
    const list = entriesByClubType.get(key) ?? [];
    list.push(entry);
    entriesByClubType.set(key, list);
  }

  for (const club of clubs) {
    routes.push({
      kind: 'club',
      club: club.slug,
      page: 'index',
      template: 'club_index',
      pathSegments: [club.slug],
    });
    routes.push({
      kind: 'club',
      club: club.slug,
      page: 'about',
      template: 'club_about',
      pathSegments: [club.slug, 'about'],
    });

    for (const type of TYPE_KEYS) {
      const list = entriesByClubType.get(`${club.slug}|${type}`) ?? [];
      if (list.length === 0) continue;
      const config = ENTRY_TYPES[type];
      routes.push({
        kind: 'type-list',
        club: club.slug,
        type,
        template: config.listTemplate,
        pathSegments: [club.slug, config.urlSegment],
      });
      for (const entry of list) {
        routes.push({
          kind: 'entry',
          club: club.slug,
          type,
          id: entry.id,
          template: config.detailTemplate,
          pathSegments: [club.slug, config.urlSegment, entry.slug],
        });
      }
    }
  }

  return routes.sort((a, b) => a.pathSegments.join('/').localeCompare(b.pathSegments.join('/')));
}

const NON_OVERRIDABLE_TEMPLATES = new Set(['index', 'about', 'clubs', 'not_found']);

/**
 * Cross-file validation over a normalized model. Shape errors are collected
 * while the model is built; this pass checks references, resources, routes,
 * type/template/component alignment and time semantics. It deliberately takes
 * a `SiteModel`, so callers can validate an already-built model without
 * re-running the adapter.
 */
export function validateSite(model: SiteModel): Diagnostic[] {
  const {
    site,
    clubs,
    entries,
    pages,
    clubPages,
    assets: assetIndex,
    templateFiles,
    componentFiles,
  } = model;
  const diagnostics: Diagnostic[] = [];

  const pathPolicy = createPathPolicy('/');
  const ownerModel: LinkOwnerModel = {
    clubs: clubs.map((club) => ({ slug: club.slug })),
    entries: entries
      .filter((entry) => !entry.example)
      .map((entry) => ({
        id: entry.id,
        slug: entry.slug,
        club: entry.club,
        type: entry.type,
      })),
  };

  for (const type of TYPE_KEYS) {
    const config = ENTRY_TYPES[type];
    try {
      assertTypeRegistryEntry(type, config.urlSegment, type);
    } catch (error) {
      addError(diagnostics, 'TYPE_REGISTRY', (error as Error).message, {
        file: 'src/schemas/content-types.ts',
      });
    }
  }
  for (const issue of typeRegistryIssues(ENTRY_TYPES)) {
    addError(diagnostics, 'TYPE_REGISTRY', issue, {
      file: 'src/schemas/content-types.ts',
    });
  }
  const siteTemplateNames = new Set([
    'index',
    'about',
    'clubs',
    'not_found',
    'club_index',
    'club_about',
  ]);
  for (const type of TYPE_KEYS) {
    for (const template of [ENTRY_TYPES[type].detailTemplate, ENTRY_TYPES[type].listTemplate]) {
      if (siteTemplateNames.has(template)) {
        addError(
          diagnostics,
          'TYPE_REGISTRY',
          `type "${type}" 的模板 "${template}" 与站点页模板重名`,
          { file: 'src/schemas/content-types.ts' },
        );
      }
    }
  }

  const requiredTemplates = new Set([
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
  ]);

  for (const name of requiredTemplates) {
    if (!templateFiles.site.includes(name)) {
      addError(diagnostics, 'TEMPLATE_MISSING', `缺少全站模板 "${name}.astro"`, {
        file: `src/site/templates/${name}.astro`,
      });
    }
  }
  // The site template directory is closed: extra templates are never routed
  // and would silently rot. Club overrides are checked separately below.
  for (const name of templateFiles.site) {
    if (!requiredTemplates.has(name)) {
      addError(
        diagnostics,
        'TEMPLATE_UNKNOWN',
        `全站模板 "${name}.astro" 不是已知模板；站点模板目录不能包含额外模板`,
        { file: `src/site/templates/${name}.astro` },
      );
    }
  }

  for (const [club, names] of Object.entries(templateFiles.clubs)) {
    for (const name of names) {
      if (NON_OVERRIDABLE_TEMPLATES.has(name)) {
        addError(
          diagnostics,
          'TEMPLATE_NOT_OVERRIDABLE',
          `社团 ${club} 不能覆盖站点模板 "${name}.astro"；站点页没有社团上下文`,
          { file: `src/clubs/${club}/templates/${name}.astro` },
        );
      } else if (!requiredTemplates.has(name)) {
        addError(
          diagnostics,
          'TEMPLATE_UNKNOWN',
          `社团 ${club} 的模板 "${name}.astro" 不是已知模板；社团不能新增 type 模板`,
          { file: `src/clubs/${club}/templates/${name}.astro` },
        );
      }
    }
  }

  for (const name of componentNames) {
    if (!componentFiles.site.includes(name)) {
      addError(diagnostics, 'COMPONENT_MISSING', `全站组件 "${name}.astro" 缺失或未登记契约`, {
        file: `src/site/components/${name}.astro`,
      });
    }
  }
  for (const name of componentFiles.site) {
    if (!(componentNames as string[]).includes(name)) {
      addError(
        diagnostics,
        'COMPONENT_CONTRACT_MISSING',
        `全站组件 "${name}.astro" 没有 props 契约`,
        { file: `src/site/components/${name}.astro` },
      );
    }
  }

  // Site nav and club links.
  for (const item of site.nav) {
    try {
      resolveNavTarget(ownerModel, pathPolicy, item.to);
    } catch (error) {
      addError(diagnostics, 'LINK_TARGET', `${item.label}: ${(error as Error).message}`, {
        file: 'src/site/content/meta.yaml',
        field: 'nav',
      });
    }
  }

  for (const club of clubs) {
    for (const item of club.meta.nav) {
      try {
        resolveNavTarget(ownerModel, pathPolicy, item.to, club.slug);
      } catch (error) {
        addError(diagnostics, 'LINK_TARGET', `${item.label}: ${(error as Error).message}`, {
          file: `src/clubs/${club.slug}/meta.yaml`,
          field: 'nav',
        });
      }
    }
    for (const link of club.meta.links) {
      try {
        const url = new URL(link.href);
        if (!['http:', 'https:', 'mailto:'].includes(url.protocol))
          throw new Error('unsupported protocol');
      } catch {
        addError(diagnostics, 'CLUB_LINK', `关联链接不是合法外链："${link.href}"`, {
          file: `src/clubs/${club.slug}/meta.yaml`,
          field: 'links',
        });
      }
    }

    const seenMembers = new Set<string>();
    for (const member of club.meta.members) {
      if (seenMembers.has(member.id)) {
        addError(diagnostics, 'MEMBER_DUPLICATE', `成员 id "${member.id}" 重复`, {
          file: `src/clubs/${club.slug}/meta.yaml`,
          field: 'members',
        });
      }
      seenMembers.add(member.id);
    }

    if (club.defaultCover && !club.meta.defaultCoverAlt) {
      addWarning(
        diagnostics,
        'DEFAULT_COVER_ALT',
        '存在默认封面但 meta.defaultCoverAlt 为空；建议提供默认封面 alt',
        { file: `src/clubs/${club.slug}/meta.yaml` },
      );
    }
  }

  const ownerRefs = new Map<string, Set<string>>();
  const registerOwner = (key: string, owner: string) => {
    // Examples are validated but do not publish routes, so they must not mask
    // the shared-asset "needs two content owners" warning.
    if (owner.startsWith('example|')) return;
    const set = ownerRefs.get(key) ?? new Set<string>();
    set.add(owner);
    ownerRefs.set(key, set);
  };

  const checkImage = (
    ref: ImageRef,
    scope: { scope: 'entry' | 'club' | 'site'; club?: string; entryId?: string },
    owner: string | undefined,
    file: string,
    field: string,
    count: boolean,
  ) => {
    try {
      const located = locateImageRef(ref, scope, assetIndex, site.externalImageHosts);
      if (located.external || !located.record) return;

      if (located.record.bytes && located.record.bytes > MAX_IMAGE_BYTES) {
        addError(diagnostics, 'IMAGE_SIZE', `图片大小超过 ${MAX_IMAGE_BYTES} 字节上限`, {
          file,
          field,
          ref: ref.src,
        });
      }

      if (count && owner) registerOwner(located.key, owner);
    } catch (error) {
      if (error instanceof AssetResolutionError) {
        addError(diagnostics, error.code, error.message, {
          file,
          field,
          ref: ref.src,
          suggestion: '裸名只查条目私有层；共享资源写 club: 或 site:；外链图片使用 https://。',
        });
      } else {
        addError(diagnostics, 'ASSET_UNKNOWN', (error as Error).message, {
          file,
          field,
          ref: ref.src,
        });
      }
    }
  };

  const checkFile = (
    ref: FileRef,
    scope: { scope: 'entry' | 'club' | 'site'; club?: string; entryId?: string },
    owner: string | undefined,
    file: string,
    field: string,
  ) => {
    try {
      const located = locateFileRef(ref, scope, assetIndex);
      if (owner) registerOwner(located.key, owner);
    } catch (error) {
      if (error instanceof AssetResolutionError) {
        addError(diagnostics, error.code, error.message, {
          file,
          field,
          ref: ref.src,
          suggestion: '附件使用本地逻辑名（裸名 / club: / site:）；外链视频请使用 videos。',
        });
      } else {
        addError(diagnostics, 'ASSET_UNKNOWN', (error as Error).message, {
          file,
          field,
          ref: ref.src,
        });
      }
    }
  };

  const timezoneValid = isValidTimeZone(site.timezone);
  if (!timezoneValid) {
    addError(diagnostics, 'TIMEZONE', `无效的 site timezone: "${site.timezone}"`, {
      file: 'src/site/content/meta.yaml',
      field: 'timezone',
    });
  }

  for (const entry of entries) {
    const file = entry.filePath;
    const scope = { scope: 'entry' as const, club: entry.club, entryId: entry.id };
    const owner = `${entry.example ? 'example|' : ''}entry:${entry.club}/${entry.type}/${entry.id}`;
    const refs: { ref: ImageRef; field: string }[] = [];
    collectImageRefs(entry.data, '', refs);

    for (const item of refs) {
      checkImage(item.ref, scope, owner, file, item.field, true);
    }

    const files: { ref: FileRef; field: string }[] = [];
    collectFileRefs(entry.data.attachments ?? [], 'attachments', files);
    for (const item of files) {
      checkFile(item.ref, scope, owner, file, item.field);
    }

    for (const ref of entry.mdxImages) {
      checkImage(ref, scope, owner, file, 'body', true);
    }

    for (const link of entry.mdxLinks) {
      try {
        resolveLinkTarget(ownerModel, pathPolicy, link, entry.club);
      } catch (error) {
        addError(diagnostics, 'LINK_TARGET', (error as Error).message, {
          file,
          field: 'body',
        });
      }
    }

    // Type capability drives the time checks: timed types (activity, and any
    // future type declaring `timed`) get the same validation.
    if (isTimedEntry(entry.data)) {
      if (timezoneValid) {
        let start: Date | undefined;
        let end: Date | undefined;
        try {
          start = parseSiteDateTime(entry.data.startAt, site.timezone);
        } catch (error) {
          addError(diagnostics, 'TIME_FORMAT', (error as Error).message, {
            file,
            field: 'startAt',
          });
        }
        if (entry.data.endAt) {
          try {
            end = parseSiteDateTime(entry.data.endAt, site.timezone);
          } catch (error) {
            addError(diagnostics, 'TIME_FORMAT', (error as Error).message, {
              file,
              field: 'endAt',
            });
          }
        }
        if (start && end && end.getTime() <= start.getTime()) {
          addError(diagnostics, 'TIME_RANGE', 'endAt 必须晚于 startAt', {
            file,
            field: 'endAt',
          });
        }
        if (entry.data.duration !== undefined) {
          const minutes = parseDurationMinutes(entry.data.duration);
          if (minutes === undefined) {
            addError(
              diagnostics,
              'DURATION_FORMAT',
              `duration 无法解析："${entry.data.duration}"；示例：2 小时、90 分钟、1 小时 30 分钟。`,
              { file, field: 'duration' },
            );
          } else if (start && end) {
            const actual = (end.getTime() - start.getTime()) / 60000;
            if (Math.abs(actual - minutes) > 0.01) {
              addError(
                diagnostics,
                'DURATION_MISMATCH',
                `duration "${entry.data.duration}" 与 endAt-startAt（${actual} 分钟）不一致`,
                { file, field: 'duration' },
              );
            }
          }
        }
      }

      if (entry.data.mapLink !== undefined && !isHttpUrl(entry.data.mapLink)) {
        addError(diagnostics, 'MAP_LINK', `mapLink 必须是 http(s) 链接："${entry.data.mapLink}"`, {
          file,
          field: 'mapLink',
        });
      }
    }

    // Videos are a common field: gallery entries can carry them too, and a
    // video object ({ src, title? }) must not be mistaken for an attachment
    // merely because it has a `src`.
    for (const [index, video] of (entry.data.videos ?? []).entries()) {
      if (!isHttpsUrl(video.src)) {
        addError(diagnostics, 'VIDEO_URL', `视频只支持 https 外链："${video.src}"`, {
          file,
          field: `videos[${index}].src`,
          ref: video.src,
        });
      }
    }
  }

  for (const page of pages) {
    const file = page.filePath;
    const scope = { scope: 'site' as const };
    const owner = `${page.example ? 'example|' : ''}page:${page.page}`;
    const refs: { ref: ImageRef; field: string }[] = [];
    collectImageRefs(page.data, '', refs);
    for (const item of refs) {
      checkImage(item.ref, scope, owner, file, item.field, true);
    }
    for (const ref of page.mdxImages) {
      checkImage(ref, scope, owner, file, 'body', true);
    }
    for (const link of page.mdxLinks) {
      try {
        resolveLinkTarget(ownerModel, pathPolicy, link);
      } catch (error) {
        addError(diagnostics, 'LINK_TARGET', (error as Error).message, {
          file,
          field: 'body',
        });
      }
    }
  }

  // Optional rich-text club about pages. They use the club shared asset scope
  // and count as a content owner like site pages; examples never count.
  for (const page of clubPages) {
    const file = page.filePath;
    const scope = { scope: 'club' as const, club: page.club };
    const owner = `${page.example ? 'example|' : ''}page:club:${page.club}/about`;
    const refs: { ref: ImageRef; field: string }[] = [];
    collectImageRefs(page.data, '', refs);
    for (const item of refs) {
      checkImage(item.ref, scope, owner, file, item.field, true);
    }
    for (const ref of page.mdxImages) {
      checkImage(ref, scope, owner, file, 'body', true);
    }
    for (const link of page.mdxLinks) {
      try {
        resolveLinkTarget(ownerModel, pathPolicy, link, page.club);
      } catch (error) {
        addError(diagnostics, 'LINK_TARGET', (error as Error).message, {
          file,
          field: 'body',
        });
      }
    }
  }

  // Meta-owned assets (structural and member avatars). These are validated but
  // not counted toward the content-sharing rule.
  if (site.seo?.ogImage) {
    checkImage(
      site.seo.ogImage,
      { scope: 'site' },
      undefined,
      'src/site/content/meta.yaml',
      'seo.ogImage',
      false,
    );
  }
  for (const club of clubs) {
    for (const member of club.meta.members) {
      if (member.avatar) {
        checkImage(
          member.avatar,
          { scope: 'club', club: club.slug },
          undefined,
          `src/clubs/${club.slug}/meta.yaml`,
          `members.${member.id}.avatar`,
          false,
        );
      }
    }
    if (club.meta.seo?.ogImage) {
      checkImage(
        club.meta.seo.ogImage,
        { scope: 'club', club: club.slug },
        undefined,
        `src/clubs/${club.slug}/meta.yaml`,
        'seo.ogImage',
        false,
      );
    }
  }

  // Structural resources (logo/banner/default-cover/member avatars/site brand)
  // follow the fixed-name conventions and are not content refs, but they still
  // need image format/size and unambiguous-name checks.
  const structuralGroups = new Map<string, AssetRecord[]>();
  for (const record of assetIndex.files) {
    if (!isStructuralAsset(record)) continue;

    const rawExtension = record.logical.split('.').pop() ?? '';
    if (
      rawExtension &&
      rawExtension !== rawExtension.toLowerCase() &&
      rawExtension !== rawExtension.toUpperCase()
    ) {
      addError(
        diagnostics,
        'STRUCTURAL_IMAGE_FORMAT',
        `结构资源图片扩展名必须是全小写或全大写："${record.logical}"`,
        { file: record.filePath, ref: record.key },
      );
    }
    const extension = rawExtension.toLowerCase();
    if (!extension || !IMAGE_EXTENSIONS.includes(extension as (typeof IMAGE_EXTENSIONS)[number])) {
      addError(
        diagnostics,
        'STRUCTURAL_IMAGE_FORMAT',
        `结构资源必须是受支持的图片格式："${record.logical}"`,
        { file: record.filePath, ref: record.key },
      );
    }
    if (record.bytes !== undefined && record.bytes > MAX_IMAGE_BYTES) {
      addError(
        diagnostics,
        'STRUCTURAL_IMAGE_SIZE',
        `结构资源大小超过 ${MAX_IMAGE_BYTES} 字节上限`,
        { file: record.filePath, ref: record.key },
      );
    }

    const rawStem = record.logical.replace(/\.[^.]+$/, '');
    // Member ids are case-sensitive (`Foo` and `foo` are distinct members), so
    // `members/` stems keep their case. Fixed-name club images and site brand
    // paths are matched case-insensitively, so their stems are lowercased.
    const keepsCase = record.scope === 'club' && record.logical.startsWith('members/');
    const stem = keepsCase ? rawStem : rawStem.toLowerCase();
    const groupKey = `${record.scope}|${record.club ?? ''}|${stem}`;
    const group = structuralGroups.get(groupKey) ?? [];
    group.push(record);
    structuralGroups.set(groupKey, group);
  }
  for (const records of structuralGroups.values()) {
    if (records.length > 1) {
      addError(
        diagnostics,
        'STRUCTURAL_AMBIGUOUS',
        `结构资源同名但扩展名重复：${records.map((record) => record.logical).join('、')}`,
        { file: records[0].filePath },
      );
    }
  }

  // Site pages must be present exactly once; examples are validated but never
  // replace the real pages.
  const pageCounts = new Map<string, number>();
  for (const page of pages) {
    if (page.example) continue;
    pageCounts.set(page.page, (pageCounts.get(page.page) ?? 0) + 1);
  }
  for (const page of SITE_PAGE_NAMES) {
    const count = pageCounts.get(page) ?? 0;
    if (count === 0) {
      addError(
        diagnostics,
        'SITE_PAGE_MISSING',
        `缺少站点页 "${page}"；需要 src/site/content/pages/${page}.mdx`,
        {
          file: `src/site/content/pages/${page}.mdx`,
        },
      );
    } else if (count > 1) {
      addError(diagnostics, 'SITE_PAGE_DUPLICATE', `站点页 "${page}" 出现多次；必须恰好一个`, {
        file: `src/site/content/pages/${page}.mdx`,
      });
    }
  }

  // Private directories without a validated entry. Examples count because
  // their bare refs use the same entry-private scope; drafts/archive are not
  // part of the model at all.
  const published = new Set(entries.map((entry) => `${entry.club}|${entry.id}`));
  for (const record of assetIndex.files) {
    if (record.scope !== 'entry' || !record.club || !record.entryId) continue;

    const ownerKey = `${record.club}|${record.entryId}`;
    if (!published.has(ownerKey)) {
      addWarning(
        diagnostics,
        'ORPHAN_PRIVATE_ASSET',
        `条目私有资源目录没有对应的已发布条目（可能是已删除条目残留）`,
        { file: record.filePath, ref: record.key },
      );
    }
  }

  // Shared content assets need at least two content owners. Structural assets
  // (logo/banner/default cover/member avatars/site brand) are exempt.
  for (const record of assetIndex.files) {
    if (record.scope === 'entry') continue;
    if (isStructuralAsset(record)) continue;

    const owners = ownerRefs.get(record.key)?.size ?? 0;
    if (owners === 0) {
      addWarning(
        diagnostics,
        'SHARED_UNUSED',
        '共享层资源没有被任何条目或站点页引用；考虑移入条目私有或删除',
        { file: record.filePath, ref: record.key },
      );
    } else if (owners === 1) {
      addWarning(
        diagnostics,
        'SHARED_SINGLE_REF',
        '共享层资源只有一个内容引用方；建议降级为条目私有',
        { file: record.filePath, ref: record.key },
      );
    }
  }

  // Entry ids are unique within a club across all types: an entry id addresses
  // the private asset directory (`assets/entries/{id}/`), which has no type
  // segment. Slug uniqueness stays per (club, type) because entry URLs include
  // the type segment. Examples are checked separately from published entries
  // so a fixture cannot shadow a real entry id.
  const seenIds = new Map<string, string>();
  for (const entry of entries) {
    const key = `${entry.example ? 'example|' : ''}${entry.club}|${entry.id}`;
    const previous = seenIds.get(key);
    if (previous) {
      addError(
        diagnostics,
        'ENTRY_ID_COLLISION',
        `条目 id "${entry.id}" 与 ${previous} 冲突；同一社团内条目 id 必须唯一（跨 type 也不允许）`,
        { file: entry.filePath, field: 'id' },
      );
    }
    seenIds.set(key, entry.filePath);
  }

  // Slug uniqueness within (club, type).
  const seenSlugs = new Map<string, string>();
  for (const entry of entries) {
    const key = `${entry.example ? 'example|' : ''}${entry.club}|${entry.type}|${entry.slug}`;
    const previous = seenSlugs.get(key);
    if (previous) {
      addError(diagnostics, 'SLUG_COLLISION', `条目 URL 段 "${entry.slug}" 与 ${previous} 冲突`, {
        file: `src/clubs/${entry.club}/content/entries/${ENTRY_TYPES[entry.type].dir}/${entry.id}`,
      });
    }
    seenSlugs.set(key, entry.id);
  }

  return diagnostics;
}

export function analyzeSite(input: RawSiteInput): SiteAnalysis {
  const diagnostics: Diagnostic[] = [];
  const assetIndex: AssetIndex = {
    records: new Map(input.assetFiles.map((record) => [record.key, record])),
    files: input.assetFiles,
  };

  const siteResult = siteMetaSchema.safeParse(input.siteMetaRaw);
  let site: SiteMeta;
  if (!siteResult.success) {
    addZodIssues(diagnostics, siteResult.error, 'src/site/content/meta.yaml');
    site = FALLBACK_SITE;
  } else {
    site = siteResult.data;
  }

  const typesResult = typesMetaSchema.safeParse(input.typesMetaRaw);
  const rawTypes = typesResult.success ? typesResult.data : {};
  if (!typesResult.success) {
    addZodIssues(diagnostics, typesResult.error, 'src/site/content/types.yaml');
  }

  const types = {} as Record<EntryType, TypeMeta>;
  for (const type of TYPE_KEYS) {
    if (rawTypes[type] === undefined) {
      types[type] = fallbackTypeMeta(type);
      addError(diagnostics, 'TYPE_META_MISSING', `types.yaml 缺少 type "${type}" 的展示文案`, {
        file: 'src/site/content/types.yaml',
        field: type,
      });
      continue;
    }
    const parsed = typeMetaSchema.safeParse(rawTypes[type]);
    if (parsed.success) {
      types[type] = parsed.data;
    } else {
      types[type] = fallbackTypeMeta(type);
      addZodIssues(diagnostics, parsed.error, 'src/site/content/types.yaml', type);
    }
  }

  for (const key of Object.keys(rawTypes)) {
    if (!(TYPE_KEYS as string[]).includes(key)) {
      addError(diagnostics, 'TYPE_META_UNKNOWN', `types.yaml 声明了未知 type "${key}"`, {
        file: 'src/site/content/types.yaml',
      });
    }
  }

  const clubs: ClubRecord[] = [];
  for (const slug of Object.keys(input.clubMetaRaw).sort()) {
    const raw = input.clubMetaRaw[slug];
    if (raw === undefined) {
      addError(diagnostics, 'CLUB_META_MISSING', '社团目录缺少 meta.yaml', {
        file: `src/clubs/${slug}/meta.yaml`,
      });
    }
    const parsed = clubMetaSchema.safeParse(raw);
    if (!parsed.success) {
      if (raw !== undefined) {
        addZodIssues(diagnostics, parsed.error, `src/clubs/${slug}/meta.yaml`);
      }
    }
    const meta = parsed.success
      ? {
          ...parsed.data,
          members: parsed.data.members.map((member) => {
            if (member.avatar) return member;
            const record = findMemberAvatar(assetIndex, slug, member.id);
            return record
              ? {
                  ...member,
                  avatar: structuralImage(record, 'club', `${member.name} avatar`),
                }
              : member;
          }),
        }
      : fallbackClubMeta(slug);

    let clubSlug: string;
    try {
      clubSlug = assertSlug(slug, { label: '社团目录 slug', reserved: true });
      if (clubSlug !== slug) {
        addError(
          diagnostics,
          'CLUB_SLUG_NOT_NORMALIZED',
          `社团目录名必须是规范化小写 slug："${slug}"`,
          {
            file: `src/clubs/${slug}`,
          },
        );
      }
    } catch (error) {
      addError(diagnostics, 'CLUB_SLUG', (error as Error).message, {
        file: `src/clubs/${slug}`,
      });
      clubSlug = slug;
    }

    if (isReservedClubSlug(clubSlug)) {
      addError(diagnostics, 'CLUB_SLUG_RESERVED', `社团 slug "${clubSlug}" 是保留字`, {
        file: `src/clubs/${slug}`,
      });
    }

    const logoRecord = findAsset(assetIndex, slug, (logical) => CLUB_LOGO_NAME.test(logical));
    const bannerRecord = findAsset(assetIndex, slug, (logical) => CLUB_BANNER_NAME.test(logical));
    const defaultCoverRecord = findAsset(assetIndex, slug, (logical) =>
      CLUB_DEFAULT_COVER_NAME.test(logical),
    );

    clubs.push({
      slug: clubSlug,
      meta,
      logo: structuralImage(logoRecord, 'club', `${meta.name} logo`),
      banner: structuralImage(bannerRecord, 'club', `${meta.name} banner`),
      defaultCover: structuralImage(
        defaultCoverRecord,
        'club',
        meta.defaultCoverAlt ?? `${meta.name} 默认封面`,
      ),
    });
  }

  clubs.sort(
    (a, b) =>
      (a.meta.order ?? Number.MAX_SAFE_INTEGER) - (b.meta.order ?? Number.MAX_SAFE_INTEGER) ||
      a.slug.localeCompare(b.slug),
  );

  const entries: EntryRecord[] = [];
  const pages: SitePageRecord[] = [];
  const clubPages: ClubPageRecord[] = [];

  for (const raw of input.contents) {
    const file = relPath(input.root, raw.filePath);
    const analysisFile = raw.analysisFilePath ?? canonicalContentPath(file);
    const isSitePage = SITE_PAGE_PATH.test(analysisFile);
    const isClubPage = CLUB_PAGE_PATH.test(analysisFile);
    const isEntry = ENTRY_PATH.test(analysisFile);

    if (isSitePage) {
      const page = analyzeSitePage(raw, input.root, diagnostics);
      if (page) pages.push(page);
      continue;
    }

    if (isClubPage) {
      const page = analyzeClubPage(raw, input.root, diagnostics);
      if (page) clubPages.push(page);
      continue;
    }

    if (!isEntry) {
      addError(
        diagnostics,
        'CONTENT_UNKNOWN',
        '无法判断内容文件是条目、站点页还是社团页；条目位于 clubs/{club}/content/entries/{type}/，站点页位于 src/site/content/pages/，社团页位于 clubs/{club}/content/pages/about.(md|mdx)',
        { file },
      );
      continue;
    }

    const analyzed = analyzeEntry(raw, input.root, diagnostics);
    if (!analyzed) continue;
    entries.push(analyzed.record);
  }

  const routes = buildRoutes(clubs, entries);

  const siteIconRecord = assetIndex.files.find(
    (record) => record.scope === 'site' && SITE_ICON_NAME.test(record.logical),
  );

  const model: SiteModel = {
    root: input.root,
    site,
    siteIcon: structuralImage(siteIconRecord, 'site', `${site.name} icon`),
    types,
    clubs,
    entries,
    pages,
    clubPages,
    assets: assetIndex,
    routes,
    templateFiles: input.templateFiles,
    componentFiles: input.componentFiles,
  };

  // Cross-file validation runs once over the normalized model.
  diagnostics.push(...validateSite(model));

  return { model, diagnostics };
}

export function buildSiteModel(input: RawSiteInput): SiteModel {
  const { model, diagnostics } = analyzeSite(input);
  const errors = diagnostics.filter((item) => item.severity === 'error');
  if (errors.length > 0) throw new SiteValidationError(diagnostics);
  return model;
}
