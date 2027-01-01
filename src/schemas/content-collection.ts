import { z } from 'zod';
import { entrySchema } from './entries';
import { clubPageSchema } from './club-pages';
import { sitePageSchema } from './site-pages';

/**
 * The single Astro content collection contains entries, site pages and
 * optional rich-text club about pages. The loader injects the path-derived
 * identity fields before calling `parseData`, so this schema can validate the
 * final discriminated shape instead of accepting an untyped record.
 */
export const contentEntrySchema = z.union([entrySchema, sitePageSchema, clubPageSchema]);

export type ContentEntryData = z.infer<typeof contentEntrySchema>;
