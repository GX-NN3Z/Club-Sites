import { z } from 'zod';

export const typeMetaSchema = z.strictObject({
  label: z.string().min(1),
  pluralLabel: z.string().min(1),
  intro: z.string().optional(),
  listIntro: z.string().optional(),
});

export type TypeMeta = z.infer<typeof typeMetaSchema>;

/** Keys are validated against the code registry by the preflight. */
export const typesMetaSchema = z.record(z.string(), typeMetaSchema);

export type TypesMeta = z.infer<typeof typesMetaSchema>;
