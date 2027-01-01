import { z } from 'zod';
import { typeIsTimed, type EntryType } from './content-types';
import { fileRefSchema, imageRefSchema, videoRefSchema } from './assets';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

const resourceFields = {
  cover: imageRefSchema.optional(),
  images: z.array(imageRefSchema).optional(),
  videos: z.array(videoRefSchema).optional(),
  attachments: z.array(fileRefSchema).optional(),
};

const baseFields = {
  title: z.string().min(1),
  summary: z.string().optional(),
  club: z.string().min(1),
  tags: z.array(z.string()).optional(),
  order: z.number().int().nonnegative().optional(),
  slug: z.string().optional(),
  theme: themeOverrideSchema.optional(),
  seo: seoOverrideSchema.optional(),
  ...resourceFields,
};

const eventFields = {
  startAt: z.string().min(1),
  endAt: z.string().min(1).optional(),
  duration: z.string().optional(),
  location: z.string().optional(),
  online: z.boolean().optional(),
  mapLink: z.string().optional(),
  hosts: z.array(z.string()).optional(),
  mentors: z.array(z.string()).optional(),
  participants: z.array(z.string()).optional(),
};

const authorFields = {
  authors: z.array(z.string()).optional(),
};

export const activitySchema = z.strictObject({
  ...baseFields,
  type: z.literal('activity'),
  ...authorFields,
  ...eventFields,
  milestones: z
    .array(
      z.strictObject({
        time: z.string().min(1),
        label: z.string().min(1),
        desc: z.string().optional(),
      }),
    )
    .optional(),
});

export const workshopSchema = z.strictObject({
  ...baseFields,
  type: z.literal('workshop'),
  ...authorFields,
});

export const gallerySchema = z.strictObject({
  ...baseFields,
  type: z.literal('gallery'),
  images: z.array(imageRefSchema).min(1),
});

export const entrySchema = z.discriminatedUnion('type', [
  activitySchema,
  workshopSchema,
  gallerySchema,
]);

export type Activity = z.infer<typeof activitySchema>;
export type Workshop = z.infer<typeof workshopSchema>;
export type Gallery = z.infer<typeof gallerySchema>;
export type Entry = z.infer<typeof entrySchema>;
export type EntryOf<T extends EntryType> = Extract<Entry, { type: T }>;
export type TimedEntry = Extract<Entry, { startAt: string }>;

export function isActivity(entry: Entry): entry is Activity {
  return entry.type === 'activity';
}

/**
 * Type-capability-driven guard. It is deliberately not a hard-coded list of
 * concrete types; adding a timed type only requires the schema branch and
 * registry capability flags.
 */
export function isTimedEntry(entry: Entry): entry is TimedEntry {
  return typeIsTimed(entry.type);
}
