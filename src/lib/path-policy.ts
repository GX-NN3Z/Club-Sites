import type { EntryType } from '../schemas/content-types';

const SLUG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;
const RESERVED_SLUGS = new Set(['about']);
const RESERVED_TYPE_URLS = new Set(['about', 'index']);
const RESERVED_TYPE_KEYS = new Set(['index']);

export class PathPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathPolicyError';
  }
}

export function normalizeSlug(input: string): string {
  return input.normalize('NFC').trim().replace(/[A-Z]/g, (char) => char.toLowerCase());
}

export function isReservedClubSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

export function isReservedTypeKey(key: string): boolean {
  return RESERVED_TYPE_KEYS.has(key);
}

export function isReservedTypeUrlSegment(segment: string): boolean {
  return RESERVED_TYPE_URLS.has(segment);
}

export function assertSlug(
  value: string,
  options: { label: string; reserved?: boolean },
): string {
  const slug = normalizeSlug(value);
  if (!slug) {
    throw new PathPolicyError(`${options.label} 不能为空`);
  }
  if (slug.startsWith('_')) {
    throw new PathPolicyError(`${options.label} 不能以 _ 开头`);
  }
  if (slug.includes('/') || slug.includes('\\')) {
    throw new PathPolicyError(`${options.label} 不能包含路径分隔符`);
  }
  if (!SLUG_PATTERN.test(slug)) {
    throw new PathPolicyError(
      `${options.label} 只能包含 Unicode 字母、数字、连字符和下划线，且必须以字母或数字开头；实际为 "${value}"`,
    );
  }
  if (options.reserved && RESERVED_SLUGS.has(slug)) {
    throw new PathPolicyError(`${options.label} "${slug}" 是保留字`);
  }
  return slug;
}

export function assertTypeRegistryEntry(
  type: EntryType,
  urlSegment: string,
  key: string,
): void {
  if (isReservedTypeKey(key)) {
    throw new PathPolicyError(`type key "${key}" 是保留字`);
  }
  if (isReservedTypeUrlSegment(urlSegment)) {
    throw new PathPolicyError(`type "${type}" 的 URL 段 "${urlSegment}" 是保留字`);
  }
  assertSlug(urlSegment, { label: `type "${type}" 的 URL 段`, reserved: true });
}

export type PathPolicy = {
  base: string;
  siteIndex(): string;
  siteAbout(): string;
  clubIndex(club: string): string;
  clubAbout(club: string): string;
  typeList(club: string, urlSegment: string): string;
  entry(club: string, urlSegment: string, slug: string): string;
  href(...segments: string[]): string;
};

function normalizeBase(base: string): string {
  if (!base || base === '/') return '/';
  const trimmed = base.startsWith('/') ? base : `/${base}`;
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

function encodeSegments(segments: string[]): string {
  return segments.map((segment) => encodeURIComponent(segment)).join('/');
}

export function createPathPolicy(base = '/'): PathPolicy {
  const normalizedBase = normalizeBase(base);

  const href = (...segments: string[]): string => {
    if (segments.length === 0) return normalizedBase;
    const encoded = encodeSegments(segments);
    return normalizedBase === '/' ? `/${encoded}` : `${normalizedBase}${encoded}`;
  };

  return {
    base: normalizedBase,
    href,
    siteIndex: () => normalizedBase,
    siteAbout: () => href('about'),
    clubIndex: (club) => href(club),
    clubAbout: (club) => href(club, 'about'),
    typeList: (club, urlSegment) => href(club, urlSegment),
    entry: (club, urlSegment, slug) => href(club, urlSegment, slug),
  };
}
