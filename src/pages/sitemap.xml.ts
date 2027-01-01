import type { APIRoute } from 'astro';
import { base } from 'astro:config/server';
import { loadSite } from '../lib/load-site';
import { createPathPolicy } from '../lib/path-policy';

export const prerender = true;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export const GET: APIRoute = async ({ site }) => {
  const model = await loadSite();
  const policy = createPathPolicy(base);
  const origin = site ?? new URL('https://example.com');
  // Sitemap routes come from the same SiteModel enumeration the pages use, so
  // they stay consistent with canonical links and never invent extra paths.
  // The 404 route is emitted as a page but never belongs in a sitemap.
  const paths = model.routes
    .filter((route) => route.kind !== 'not-found')
    .map((route) => policy.href(...route.pathSegments));

  const urls = [...new Set(paths)]
    .map((path) => `  <url><loc>${escapeXml(new URL(path, origin).href)}</loc></url>`)
    .join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
