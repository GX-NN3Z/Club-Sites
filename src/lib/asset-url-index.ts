/**
 * Build-time URLs for non-image content assets (attachments). Astro's image
 * pipeline handles images separately in image-index.ts; this index only
 * guarantees that referenced files are emitted as static assets and gives the
 * page assembly a stable URL to link to.
 */
const modules = import.meta.glob(
  [
    '/src/clubs/*/content/assets/**/*',
    '!/src/clubs/*/content/assets/**/_*/**/*',
    '!/src/clubs/*/content/assets/**/_*',
    '/src/site/content/assets/**/*',
    '!/src/site/content/assets/**/_*/**/*',
    '!/src/site/content/assets/**/_*',
  ],
  { eager: true, query: '?url', import: 'default' },
) as Record<string, string>;

export const assetUrls = new Map(
  Object.entries(modules)
    .filter(([key]) => !key.split('/').some((part) => part.startsWith('_')))
    .map(([key, value]) => [key.replace(/^\//, ''), value]),
);
