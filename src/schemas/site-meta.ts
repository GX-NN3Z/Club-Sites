import { z } from 'zod';
import { navItemSchema } from './links';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

export const siteMetaSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1),
  timezone: z.string().min(1).default('Asia/Shanghai'),
  theme: themeOverrideSchema.optional(),
  nav: z.array(navItemSchema),
  footer: z.string().optional(),
  seo: seoOverrideSchema.optional(),
  externalImageHosts: z.array(z.string().min(1)).default([]),
});

export type SiteMeta = z.infer<typeof siteMetaSchema>;
