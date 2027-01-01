import { z } from 'zod';
import { imageRefSchema } from './assets';
import { navItemSchema } from './links';
import { seoOverrideSchema, themeOverrideSchema } from './page-meta';

export const memberSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.string().optional(),
  avatar: imageRefSchema.optional(),
});

export type Member = z.infer<typeof memberSchema>;

export const clubLinkSchema = z.strictObject({
  label: z.string().min(1),
  href: z.string().min(1),
});

export const clubMetaSchema = z.strictObject({
  name: z.string().min(1),
  intro: z.string().min(1),
  theme: themeOverrideSchema.optional(),
  nav: z.array(navItemSchema),
  members: z.array(memberSchema),
  links: z.array(clubLinkSchema),
  order: z.number().int().nonnegative().optional(),
  defaultCoverAlt: z.string().optional(),
  seo: seoOverrideSchema.optional(),
});

export type ClubMeta = z.infer<typeof clubMetaSchema>;
