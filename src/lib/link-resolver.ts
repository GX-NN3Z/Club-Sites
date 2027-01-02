import type { LinkTarget } from '../schemas/links';
import { ENTRY_TYPES, type EntryType } from '../schemas/content-types';
import type { PathPolicy } from './path-policy';

export type LinkOwnerModel = {
  clubs: { slug: string }[];
  entries: { id: string; slug: string; club: string; type: EntryType }[];
};

export class LinkResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkResolutionError';
  }
}

function assertClub(model: LinkOwnerModel, club: string | undefined): string {
  if (!club) throw new LinkResolutionError('缺少 club，无法解析链接');
  if (!model.clubs.some((item) => item.slug === club)) {
    throw new LinkResolutionError(`社团 "${club}" 不存在`);
  }
  return club;
}

export function resolveLinkTarget(
  model: LinkOwnerModel,
  policy: PathPolicy,
  target: LinkTarget,
  currentClub?: string,
): string {
  switch (target.to) {
    case 'site-index':
      return policy.siteIndex();
    case 'site-about':
      return policy.siteAbout();
    case 'site-clubs':
      return policy.siteClubs();
    case 'external': {
      let url: URL;
      try {
        url = new URL(target.href);
      } catch {
        throw new LinkResolutionError(`外链 URL 不合法："${target.href}"`);
      }
      if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) {
        throw new LinkResolutionError(`外链协议不受支持："${target.href}"`);
      }
      return target.href;
    }
    case 'club-index': {
      const club = assertClub(model, target.club ?? currentClub);
      return policy.clubIndex(club);
    }
    case 'club-about': {
      const club = assertClub(model, target.club ?? currentClub);
      return policy.clubAbout(club);
    }
    case 'type-list': {
      const club = assertClub(model, target.club ?? currentClub);
      const exists = model.entries.some(
        (entry) => entry.club === club && entry.type === target.type,
      );
      if (!exists) {
        throw new LinkResolutionError(`社团 "${club}" 没有 type "${target.type}" 的已发布条目`);
      }
      return policy.typeList(club, typeUrlSegment(target.type));
    }
    case 'entry': {
      const club = assertClub(model, target.club ?? currentClub);
      const entry = model.entries.find(
        (item) => item.club === club && item.type === target.type && item.id === target.id,
      );
      if (!entry) {
        throw new LinkResolutionError(
          `条目不存在：club="${club}", type="${target.type}", id="${target.id}"`,
        );
      }
      return policy.entry(club, typeUrlSegment(entry.type), entry.slug);
    }
  }
}

function typeUrlSegment(type: EntryType): string {
  return ENTRY_TYPES[type].urlSegment;
}

export function createLinkResolver(model: LinkOwnerModel, policy: PathPolicy) {
  return {
    resolve: (target: LinkTarget, currentClub?: string): string =>
      resolveLinkTarget(model, policy, target, currentClub),
    resolveNav: (target: LinkTarget, currentClub?: string): string | undefined =>
      resolveNavTarget(model, policy, target, currentClub),
  };
}

/**
 * Navigation targets resolve like content links, except that a `type-list`
 * pointing at a known club with no published entries is omitted (`undefined`)
 * instead of being an error: the site only generates list pages for
 * non-empty (club, type) pairs. Explicit content links still go through
 * `resolveLinkTarget` and keep throwing for an empty type list.
 */
export function resolveNavTarget(
  model: LinkOwnerModel,
  policy: PathPolicy,
  target: LinkTarget,
  currentClub?: string,
): string | undefined {
  if (target.to === 'type-list') {
    const club = target.club ?? currentClub;
    if (club !== undefined && model.clubs.some((item) => item.slug === club)) {
      const hasEntries = model.entries.some(
        (entry) => entry.club === club && entry.type === target.type,
      );
      if (!hasEntries) return undefined;
    }
  }
  return resolveLinkTarget(model, policy, target, currentClub);
}
