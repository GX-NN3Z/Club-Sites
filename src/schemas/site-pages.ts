import { z } from 'zod';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

export const sitePageSchema = z.strictObject({
  kind: z.literal('site-page'),
  page: z.enum(['index', 'about']),
  title: z.string().min(1),
  description: z.string().optional(),
  theme: themeOverrideSchema.optional(),
  seo: seoOverrideSchema.optional(),
});

export type SitePage = z.infer<typeof sitePageSchema>;
