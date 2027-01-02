import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import type { ImageRef, ResolvedImage, ResolvedFile, AssetResolverPort } from './assets';
import type { LinkTarget, LinkResolverPort } from './links';
import type { TypeMeta } from './type-meta';
import type { Member } from './club-meta';
import type { ResolvedSeo, ResolvedTheme } from './page-meta';
import type { Entry, EntryOf } from './entries';
import { ENTRY_TYPES, type EntryType } from './content-types';
import type { BoundComponents } from './component-props';

export type MdxContent = AstroComponentFactory;

export type ContentHeading = {
  depth: number;
  slug: string;
  text: string;
};

export type ResolvedNav = {
  label: string;
  href: string;
};

export type ClubLink = {
  label: string;
  href: string;
};

export type MemberView = Member;

export type SiteView = {
  name: string;
  description: string;
  timezone: string;
  homeHref: string;
  clubsHref: string;
  icon?: string;
  nav: ResolvedNav[];
  clubs: ClubLink[];
  footer?: string;
  externalImageHosts: string[];
};

export type ClubView = {
  slug: string;
  name: string;
  intro: string;
  nav: ResolvedNav[];
  members: MemberView[];
  links: ClubLink[];
  logo?: ImageRef;
  banner?: ImageRef;
  defaultCover?: ImageRef;
  defaultCoverAlt?: string;
  order?: number;
};

export type EntrySummary = {
  id: string;
  type: EntryType;
  club: string;
  clubName: string;
  title: string;
  summary?: string;
  cover?: ResolvedImage;
  startAt?: string;
  startAtLabel?: string;
  order?: number;
  tags?: string[];
  authors?: string[];
  to: LinkTarget;
};

export type ResolvedVideo = {
  src: string;
  title?: string;
  poster?: ResolvedImage;
};

export type EntryMedia = {
  videos: ResolvedVideo[];
  attachments: ResolvedFile[];
};

export type ClubSummary = {
  slug: string;
  name: string;
  intro: string;
  logo?: ResolvedImage;
  defaultCover?: ResolvedImage;
  theme: ResolvedTheme;
  typeCounts: ClubTypeCount[];
  to: LinkTarget;
};

export type ClubTypeCount = {
  type: EntryType;
  label: string;
  count: number;
};

export type SiteTypeClub = {
  label: string;
  href: string;
  logo?: ResolvedImage;
};

export type SiteTypeGroup = {
  type: EntryType;
  meta: TypeMeta;
  clubs: SiteTypeClub[];
};

export type SiteIndexData = {
  clubs: ClubSummary[];
  upcoming: EntrySummary[];
  recentPast: EntrySummary[];
  byType: SiteTypeGroup[];
};

export type SiteClubsData = {
  title: string;
  summary?: string;
  clubs: ClubSummary[];
};

export type TypeGroup = {
  type: EntryType;
  meta: TypeMeta;
  entries: EntrySummary[];
  to: LinkTarget;
};

export type ClubIndexData = {
  featured: EntrySummary[];
  latest: EntrySummary[];
  byType: TypeGroup[];
};

export type ClubAboutData = {
  members: MemberView[];
  links: ClubLink[];
};

export type TypeListData = {
  meta: TypeMeta;
  entries: EntrySummary[];
};

export type PageServices = {
  site: SiteView;
  theme: ResolvedTheme;
  seo: ResolvedSeo;
  components: BoundComponents;
  assets: AssetResolverPort;
  urls: LinkResolverPort;
  now: Date;
};

export type PageContext =
  | (PageServices & {
      kind: 'site';
      page: 'index';
      data: SiteIndexData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & {
      kind: 'site';
      page: 'about';
      content: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & {
      kind: 'site';
      page: 'clubs';
      data: SiteClubsData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & { kind: 'not-found' })
  | (PageServices & {
      kind: 'club';
      club: ClubView;
      page: 'index';
      data: ClubIndexData;
    })
  | (PageServices & {
      kind: 'club';
      club: ClubView;
      page: 'about';
      data: ClubAboutData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & {
      kind: 'type-list';
      club: ClubView;
      type: EntryType;
      data: TypeListData;
    })
  | (PageServices & {
      kind: 'entry';
      club: ClubView;
      entry: Entry;
      content?: MdxContent;
      headings: ContentHeading[];
      media: EntryMedia;
    });

export type SiteIndexProps = Extract<PageContext, { kind: 'site'; page: 'index' }>;
export type SiteAboutProps = Extract<PageContext, { kind: 'site'; page: 'about' }>;
export type SiteClubsProps = Extract<PageContext, { kind: 'site'; page: 'clubs' }>;
export type NotFoundProps = Extract<PageContext, { kind: 'not-found' }>;
export type ClubIndexProps = Extract<PageContext, { kind: 'club'; page: 'index' }>;
export type ClubAboutProps = Extract<PageContext, { kind: 'club'; page: 'about' }>;
export type EntryProps<T extends EntryType> = Omit<
  Extract<PageContext, { kind: 'entry' }>,
  'entry'
> & { entry: EntryOf<T> };

export type TypeListProps<T extends EntryType> = Omit<
  Extract<PageContext, { kind: 'type-list' }>,
  'type'
> & { type: T };

/**
 * Template contract map used by the generated registry. Detail/list template
 * keys are derived from the type registry, so adding a type automatically adds
 * its template contracts; only the schema/registry/type meta/template files
 * have to be added.
 */
export type TemplateContracts = {
  index: SiteIndexProps;
  about: SiteAboutProps;
  clubs: SiteClubsProps;
  not_found: NotFoundProps;
  club_index: ClubIndexProps;
  club_about: ClubAboutProps;
} & {
  [T in EntryType as (typeof ENTRY_TYPES)[T]['detailTemplate']]: EntryProps<T>;
} & {
  [T in EntryType as (typeof ENTRY_TYPES)[T]['listTemplate']]: TypeListProps<T>;
};
