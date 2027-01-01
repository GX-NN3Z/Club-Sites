/**
 * Global content type registry. This is a code contract, not content data.
 * Adding a type is a contract change: schema branch + registry entry +
 * display metadata in site/content/types.yaml + detail/list templates.
 *
 * `capabilities` lets the model and assembly layer treat a type generically:
 * time handling, body validation, "latest" membership and manual ordering are
 * all read from this registry instead of branching on concrete type keys.
 */
export const ENTRY_TYPES = {
  activity: {
    dir: 'activities',
    urlSegment: 'activity',
    format: 'mdx',
    detailTemplate: 'club_activity',
    listTemplate: 'club_activity_index',
    capabilities: {
      timed: true,
      hasBody: true,
      latest: true,
      ordering: 'order-then-time',
    },
  },
  workshop: {
    dir: 'workshops',
    urlSegment: 'workshop',
    format: 'mdx',
    detailTemplate: 'club_workshop',
    listTemplate: 'club_workshop_index',
    capabilities: {
      timed: true,
      hasBody: true,
      latest: true,
      ordering: 'order-then-time',
    },
  },
  gallery: {
    dir: 'galleries',
    urlSegment: 'gallery',
    format: 'yaml',
    detailTemplate: 'club_gallery',
    listTemplate: 'club_gallery_index',
    capabilities: {
      timed: false,
      hasBody: false,
      latest: false,
      ordering: 'order',
    },
  },
} as const;

export type EntryType = keyof typeof ENTRY_TYPES;
export type EntryFormat = (typeof ENTRY_TYPES)[EntryType]['format'];

export const TYPE_KEYS = Object.keys(ENTRY_TYPES) as EntryType[];

export const TYPE_BY_DIR: ReadonlyMap<string, EntryType> = new Map(
  TYPE_KEYS.map((key) => [ENTRY_TYPES[key].dir, key]),
);

export function isEntryType(value: string): value is EntryType {
  return (TYPE_KEYS as string[]).includes(value);
}

export function typeFromDir(dir: string): EntryType | undefined {
  return TYPE_BY_DIR.get(dir);
}

export function typeIsTimed(type: EntryType): boolean {
  return ENTRY_TYPES[type].capabilities.timed;
}

export function typeHasBody(type: EntryType): boolean {
  return ENTRY_TYPES[type].capabilities.hasBody;
}

export function typeIsLatest(type: EntryType): boolean {
  return ENTRY_TYPES[type].capabilities.latest;
}

export function typeOrdering(type: EntryType): (typeof ENTRY_TYPES)[EntryType]['capabilities']['ordering'] {
  return ENTRY_TYPES[type].capabilities.ordering;
}

type TypeRegistryEntryLike = {
  readonly dir: string;
  readonly urlSegment: string;
  readonly detailTemplate: string;
  readonly listTemplate: string;
};

/**
 * Cross-entry uniqueness checks for the type registry. The per-entry
 * `assertTypeRegistryEntry` checks reserved words; this function catches two
 * types sharing a directory, URL segment or template name.
 */
export function typeRegistryIssues(
  registry: Record<string, TypeRegistryEntryLike>,
): string[] {
  const issues: string[] = [];
  const fields: { name: keyof TypeRegistryEntryLike; label: string }[] = [
    { name: 'dir', label: '目录' },
    { name: 'urlSegment', label: 'URL 段' },
  ];
  for (const field of fields) {
    const seen = new Map<string, string>();
    for (const [type, entry] of Object.entries(registry)) {
      const value = entry[field.name];
      const previous = seen.get(value);
      if (previous) {
        issues.push(`type "${previous}" 与 "${type}" 共用${field.label} "${value}"`);
      }
      seen.set(value, type);
    }
  }

  const templates = new Map<string, string>();
  for (const [type, entry] of Object.entries(registry)) {
    for (const template of [entry.detailTemplate, entry.listTemplate]) {
      const previous = templates.get(template);
      if (previous) {
        issues.push(`type "${previous}" 与 "${type}" 共用模板 "${template}"`);
      }
      templates.set(template, type);
    }
  }
  return issues;
}
