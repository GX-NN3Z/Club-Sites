import type { APIRoute } from 'astro';
import { base } from 'astro:config/server';
import { loadSite } from '../lib/load-site';
import { createPathPolicy } from '../lib/path-policy';
import { ENTRY_TYPES, TYPE_KEYS } from '../schemas/content-types';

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
  const paths: string[] = [policy.siteIndex(), policy.siteAbout()];

  for (const club of model.clubs) {
    paths.push(policy.clubIndex(club.slug), policy.clubAbout(club.slug));
    for (const type of TYPE_KEYS) {
      const entries = model.entries.filter(
        (entry) => !entry.example && entry.club === club.slug && entry.type === type,
      );
      if (entries.length === 0) continue;
      const config = ENTRY_TYPES[type];
      paths.push(policy.typeList(club.slug, config.urlSegment));
      for (const entry of entries) {
        paths.push(policy.entry(club.slug, config.urlSegment, entry.slug));
      }
    }
  }

  const urls = [...new Set(paths)]
    .map((path) => `  <url><loc>${escapeXml(new URL(path, origin).href)}</loc></url>`)
    .join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
};
