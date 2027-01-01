import { defineCollection } from 'astro:content';
import { clubContentLoader } from './lib/content-loader';
import { contentEntrySchema } from './schemas/content-collection';

const content = defineCollection({
  // One collection carries entries and site pages. The loader injects the
  // path-derived identity fields, then parseData validates the strict union,
  // so getCollection('content') exposes typed data instead of `any`.
  loader: clubContentLoader(),
  schema: contentEntrySchema,
});

export const collections = { content };
