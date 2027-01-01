import { z } from 'zod';
import type { ImageMetadata } from 'astro';

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'svg'] as const;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const imageRefSchema = z.strictObject({
  src: z.string().min(1),
  alt: z.string(),
  caption: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export type ImageRef = z.infer<typeof imageRefSchema>;

export const videoRefSchema = z.strictObject({
  src: z.string().min(1),
  title: z.string().optional(),
  poster: imageRefSchema.optional(),
});

export type VideoRef = z.infer<typeof videoRefSchema>;

export const fileRefSchema = z.strictObject({
  src: z.string().min(1),
  label: z.string().optional(),
});

export type FileRef = z.infer<typeof fileRefSchema>;

/**
 * The presentation-side image value. `src` is an Astro ImageMetadata for
 * local images and a URL string for external images.
 */
export type ResolvedImage = {
  kind: 'image';
  src: ImageMetadata | string;
  alt: string;
  caption?: string;
  width?: number;
  height?: number;
  external: boolean;
};

export type ResolvedFile = {
  src: string;
  label?: string;
};

export type AssetScope = 'entry' | 'club' | 'site';

export type AssetLocation = {
  scope: AssetScope;
  club?: string;
  entryId?: string;
  path: string;
};

export type AssetRecord = {
  key: string;
  filePath: string;
  scope: AssetScope;
  club?: string;
  entryId?: string;
  logical: string;
  image?: ImageMetadata;
  bytes?: number;
  /** Build-time URL for non-image assets (attachments). */
  url?: string;
};

export type AssetIndex = {
  records: Map<string, AssetRecord>;
  files: AssetRecord[];
};

export function isExternalImageRef(ref: ImageRef): boolean {
  return /^https:\/\//i.test(ref.src);
}

export interface AssetResolverPort {
  resolveImage(ref: ImageRef): ResolvedImage;
  resolveFile(ref: FileRef): ResolvedFile;
}
