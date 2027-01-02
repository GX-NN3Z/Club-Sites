import { z } from 'zod';
import { imageRefSchema } from './assets';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

export const SITE_PAGE_NAMES = ['index', 'about', 'clubs'] as const;
export type SitePageName = (typeof SITE_PAGE_NAMES)[number];

export const sitePageSchema = z.strictObject({
  kind: z.literal('site-page'),
  page: z.enum(SITE_PAGE_NAMES),
  title: z.string().min(1),
  summary: z.string().optional(),
  cover: imageRefSchema.optional(),
  tags: z.array(z.string()).optional(),
  order: z.number().int().nonnegative().optional(),
  slug: z.string().optional(),
  theme: themeOverrideSchema.optional(),
  seo: seoOverrideSchema.optional(),
});

export type SitePage = z.infer<typeof sitePageSchema>;
