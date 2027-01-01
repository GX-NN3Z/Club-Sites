import type { ImageMetadata } from 'astro';

/**
 * Vite/Astro image imports. Only modules used by the page assembly import this
 * file; the content loader preflight never does.
 */
const modules = import.meta.glob(
  [
    '/src/clubs/*/content/assets/**/*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
    '!/src/clubs/*/content/assets/**/_*/**/*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
    '!/src/clubs/*/content/assets/**/_*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
    '/src/site/content/assets/**/*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
    '!/src/site/content/assets/**/_*/**/*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
    '!/src/site/content/assets/**/_*.{png,jpg,jpeg,webp,avif,svg,PNG,JPG,JPEG,WEBP,AVIF,SVG}',
  ],
  { eager: true, import: 'default' },
) as Record<string, ImageMetadata>;

export const imageMetadata = new Map(
  Object.entries(modules)
    .filter(([key]) => !key.split('/').some((part) => part.startsWith('_')))
    .map(([key, value]) => [key.replace(/^\//, ''), value]),
);
