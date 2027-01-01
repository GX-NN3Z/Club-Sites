import { z } from 'zod';
import { imageRefSchema } from './assets';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

/**
 * Optional rich-text club about page at
 * `src/clubs/{club}/content/pages/about.(md|mdx)`. `club` and `page` are
 * path-derived; the loader injects them so authors only write content fields.
 */
export const clubPageSchema = z.strictObject({
  kind: z.literal('club-page'),
  page: z.literal('about'),
  club: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().optional(),
  cover: imageRefSchema.optional(),
  tags: z.array(z.string()).optional(),
  order: z.number().int().nonnegative().optional(),
  slug: z.string().optional(),
  theme: themeOverrideSchema.optional(),
  seo: seoOverrideSchema.optional(),
});

export type ClubPage = z.infer<typeof clubPageSchema>;
