import { z } from 'zod';
import { imageRefSchema, type ImageRef } from './assets';

export const THEME_TOKEN_KEYS = [
  'primary',
  'accent',
  'background',
  'surface',
  'text',
  'muted',
] as const;

export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number];

const color = z
  .string()
  .regex(
    /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
    '必须是 3/4/6/8 位十六进制颜色，例如 #1f6feb',
  );

export const themeOverrideSchema = z.strictObject({
  primary: color.optional(),
  accent: color.optional(),
  background: color.optional(),
  surface: color.optional(),
  text: color.optional(),
  muted: color.optional(),
});

export type ThemeOverride = z.infer<typeof themeOverrideSchema>;
export type ResolvedTheme = Record<ThemeTokenKey, string>;

export const themeDefaults: ResolvedTheme = {
  primary: '#1f6feb',
  accent: '#f59e0b',
  background: '#f8fafc',
  surface: '#ffffff',
  text: '#0f172a',
  muted: '#64748b',
};

export const seoOverrideSchema = z.strictObject({
  title: z.string().optional(),
  description: z.string().optional(),
  ogImage: imageRefSchema.optional(),
  noindex: z.boolean().optional(),
});

export type SeoOverride = z.infer<typeof seoOverrideSchema>;

export type ResolvedSeo = {
  title: string;
  description: string;
  ogImage?: ImageRef;
  /** Resolved, layout-ready image URL (relative or absolute). */
  ogImageUrl?: string;
  noindex: boolean;
};
