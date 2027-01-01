import { z } from 'zod';
import { entrySchema } from './entries';
import { sitePageSchema } from './site-pages';

/**
 * The single Astro content collection contains both entries and site pages.
 * The loader injects the path-derived identity fields before calling
 * `parseData`, so this schema can validate the final discriminated shape
 * instead of accepting an untyped record.
 */
export const contentEntrySchema = z.union([entrySchema, sitePageSchema]);

export type ContentEntryData = z.infer<typeof contentEntrySchema>;
