import { z } from 'zod';
import { imageRefSchema, type ImageRef, type ResolvedImage } from './assets';
import { linkTargetSchema, type LinkTarget } from './links';

/**
 * Content-facing component contracts. MDX authors and templates write these
 * shapes. Pure component implementations receive the resolved view below.
 */
export const componentContentSchemas = {
  Hero: z.strictObject({
    title: z.string().min(1),
    subtitle: z.string().optional(),
    cover: imageRefSchema.optional(),
    background: imageRefSchema.optional(),
    backgroundSize: z.enum(['cover', 'contain', 'auto']).optional(),
    backgroundPosition: z
      .enum([
        'center',
        'top',
        'bottom',
        'left',
        'right',
        'top left',
        'top right',
        'bottom left',
        'bottom right',
      ])
      .optional(),
    backgroundMaxWidth: z
      .string()
      .regex(/^(?:0|\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex))$/)
      .optional(),
    backgroundMaxHeight: z
      .string()
      .regex(/^(?:0|\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex))$/)
      .optional(),
    backgroundOpacity: z.number().min(0).max(1).optional(),
    headingLevel: z.union([z.literal(1), z.literal(2)]).optional(),
    actions: z
      .array(
        z.strictObject({
          label: z.string().min(1),
          to: linkTargetSchema,
        }),
      )
      .optional(),
  }),
  Card: z.strictObject({
    title: z.string().min(1),
    summary: z.string().optional(),
    cover: imageRefSchema.optional(),
    to: linkTargetSchema,
    meta: z.string().optional(),
  }),
  ClubCard: z.strictObject({
    name: z.string().min(1),
    intro: z.string().min(1),
    logo: imageRefSchema.optional(),
    meta: z.array(z.string().min(1)).optional(),
    action: z
      .strictObject({
        label: z.string().min(1),
        to: linkTargetSchema,
      })
      .optional(),
    to: linkTargetSchema,
  }),
  Badge: z.strictObject({
    text: z.string().min(1),
    variant: z.enum(['default', 'accent', 'success']).optional(),
  }),
  Gallery: z.strictObject({
    images: z.array(imageRefSchema).min(1),
    columns: z.number().int().positive().optional(),
  }),
  Image: z.strictObject({
    src: z.string().min(1),
    alt: z.string(),
    caption: z.string().optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
  }),
  Link: z.strictObject({
    to: linkTargetSchema,
  }),
  Timeline: z.strictObject({
    items: z
      .array(
        z.strictObject({
          time: z.string().min(1),
          label: z.string().min(1),
          desc: z.string().optional(),
        }),
      )
      .min(1),
  }),
  MemberList: z.strictObject({
    members: z
      .array(
        z.strictObject({
          name: z.string().min(1),
          role: z.string().optional(),
          avatar: imageRefSchema.optional(),
        }),
      )
      .min(1),
  }),
  CTA: z.strictObject({
    title: z.string().min(1),
    summary: z.string().optional(),
    label: z.string().min(1).optional(),
    to: linkTargetSchema,
  }),
  CodeBlock: z.strictObject({
    code: z.string().min(1),
    language: z.string().min(1).optional(),
    title: z.string().optional(),
  }),
  Table: z.strictObject({
    headers: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())),
    caption: z.string().optional(),
  }),
  Tabs: z.strictObject({
    tabs: z
      .array(
        z.strictObject({
          label: z.string().min(1),
          content: z.string().min(1),
        }),
      )
      .min(1),
  }),
} as const;

export type ComponentContentContracts = {
  [K in keyof typeof componentContentSchemas]: z.infer<(typeof componentContentSchemas)[K]>;
};

export type ComponentName = keyof ComponentContentContracts;

export const componentNames = Object.keys(componentContentSchemas) as ComponentName[];

export function isComponentName(value: string): value is ComponentName {
  return (componentNames as string[]).includes(value);
}

export type ResolvedProps<T> = T extends ImageRef
  ? ResolvedImage
  : T extends LinkTarget
    ? string
    : T extends readonly (infer U)[]
      ? ResolvedProps<U>[]
      : T extends object
        ? { [K in keyof T]: ResolvedProps<T[K]> }
        : T;

export type ImageResolvedProps = {
  image: ResolvedImage;
  caption?: string;
};

/** Pure implementations receive resolved images and URL strings. */
export type ComponentResolvedContracts = {
  [K in keyof ComponentContentContracts]: K extends 'Image'
    ? ImageResolvedProps
    : ResolvedProps<ComponentContentContracts[K]>;
};

/**
 * Templates may pass already-resolved values for list/summary data (where the
 * content item is not the current entry, so a single page-level scope cannot
 * resolve a bare private ref). MDX is stricter and is validated against the
 * content contract above.
 */
export type ViewProps<T> = T extends ImageRef
  ? ImageRef | ResolvedImage
  : T extends LinkTarget
    ? LinkTarget | string
    : T extends readonly (infer U)[]
      ? ViewProps<U>[]
      : T extends object
        ? { [K in keyof T]: ViewProps<T[K]> }
        : T;

/**
 * The table templates and MDX receive. It is a function component type so
 * Astro's JSX checking sees props. At runtime each entry is an Astro component
 * factory bound to the page's asset/link resolvers. `Image` is a special
 * boundary component (src/alt), so it keeps its content shape.
 */
export type BoundComponents = {
  [K in keyof ComponentContentContracts]: K extends 'Image'
    ? (props: ComponentContentContracts[K]) => unknown
    : (props: ViewProps<ComponentContentContracts[K]>) => unknown;
};

export type ResolvedHeroProps = ComponentResolvedContracts['Hero'];
export type ResolvedCardProps = ComponentResolvedContracts['Card'];
export type ResolvedClubCardProps = ComponentResolvedContracts['ClubCard'];
export type ResolvedBadgeProps = ComponentResolvedContracts['Badge'];
export type ResolvedGalleryProps = ComponentResolvedContracts['Gallery'];
export type ResolvedImageProps = ComponentResolvedContracts['Image'];
export type ResolvedLinkProps = ComponentResolvedContracts['Link'];
export type ResolvedTimelineProps = ComponentResolvedContracts['Timeline'];
export type ResolvedMemberListProps = ComponentResolvedContracts['MemberList'];
export type ResolvedCtaProps = ComponentResolvedContracts['CTA'];
export type ResolvedCodeBlockProps = ComponentResolvedContracts['CodeBlock'];
export type ResolvedTableProps = ComponentResolvedContracts['Table'];
export type ResolvedTabsProps = ComponentResolvedContracts['Tabs'];
