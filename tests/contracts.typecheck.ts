import type { Assert, Compatible } from '../src/schemas/contract-check';
import type { EntryType } from '../src/schemas/content-types';
import type { TypeMeta } from '../src/schemas/type-meta';
import type {
  ClubSummary,
  ContentHeading,
  EntrySummary,
  PageContext,
  SiteIndexData,
  SiteTypeClub,
  SiteTypeGroup,
  SiteView,
} from '../src/schemas/template-props';

// Exact contract/implementation shape passes.
export type Exact = Assert<
  Compatible<
    { text: string; variant?: 'default' | 'accent' },
    { text: string; variant?: 'default' | 'accent' }
  >
>;

export type NarrowedOptional = Assert<
  // @ts-expect-error narrowing an optional prop's accepted values must fail
  Compatible<
    { text: string; variant?: 'default' },
    { text: string; variant?: 'default' | 'accent' }
  >
>;

export type ExtraRequired = Assert<
  // @ts-expect-error an extra required implementation prop must fail
  Compatible<{ text: string; tone: string }, { text: string }>
>;

export type MissingRequired = Assert<
  // @ts-expect-error a missing required contract prop must fail
  Compatible<{ text: string }, { text: string; title: string }>
>;

export type RequiredWhereOptional = Assert<
  // @ts-expect-error a required implementation prop where the contract has it optional must fail
  Compatible<{ text: string; variant: 'default' }, { text: string; variant?: 'default' }>
>;

// Page-data contracts: headings, entry summary identity/authors, footer club
// directory, site type directory and complete club themes.
export type ContentHeadingShape = Assert<
  Compatible<ContentHeading, { depth: number; slug: string; text: string }>
>;

export type EntrySummaryIdentity = Assert<
  Compatible<
    Pick<EntrySummary, 'club' | 'clubName' | 'authors'>,
    { club: string; clubName: string; authors?: string[] }
  >
>;

export type SiteViewClubDirectory = Assert<
  Compatible<SiteView['clubs'], { label: string; href: string }[]>
>;

export type SiteTypeGroupShape = Assert<
  Compatible<SiteTypeGroup, { type: EntryType; meta: TypeMeta; clubs: SiteTypeClub[] }>
>;

export type SiteTypeClubShape = Assert<
  Compatible<
    SiteTypeClub,
    { label: string; href: string; logo?: import('../src/schemas/assets').ResolvedImage }
  >
>;

export type SiteIndexTypeDirectory = Assert<Compatible<SiteIndexData['byType'], SiteTypeGroup[]>>;

export type ClubSummaryCompleteTheme = Assert<
  Compatible<
    ClubSummary['theme'],
    Record<'primary' | 'accent' | 'background' | 'surface' | 'text' | 'muted', string>
  >
>;

// MDX page contexts must always carry a headings array, including when the
// rendered content itself is optional.
export type SiteIndexHeadingsRequired = Assert<
  // @ts-expect-error headings is required on the site index page context
  Compatible<
    Omit<Extract<PageContext, { kind: 'site'; page: 'index' }>, 'headings'>,
    Extract<PageContext, { kind: 'site'; page: 'index' }>
  >
>;

export type SiteAboutHeadingsRequired = Assert<
  // @ts-expect-error headings is required on the site about page context
  Compatible<
    Omit<Extract<PageContext, { kind: 'site'; page: 'about' }>, 'headings'>,
    Extract<PageContext, { kind: 'site'; page: 'about' }>
  >
>;

export type ClubAboutHeadingsRequired = Assert<
  // @ts-expect-error headings is required on the club about page context
  Compatible<
    Omit<Extract<PageContext, { kind: 'club'; page: 'about' }>, 'headings'>,
    Extract<PageContext, { kind: 'club'; page: 'about' }>
  >
>;

export type EntryHeadingsRequired = Assert<
  // @ts-expect-error headings is required on the entry page context
  Compatible<
    Omit<Extract<PageContext, { kind: 'entry' }>, 'headings'>,
    Extract<PageContext, { kind: 'entry' }>
  >
>;
