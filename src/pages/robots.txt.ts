import type { APIRoute } from 'astro';
import { base } from 'astro:config/server';
import { createPathPolicy } from '../lib/path-policy';

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const policy = createPathPolicy(base);
  const origin = site ?? new URL('https://example.com');
  const sitemap = new URL(policy.href('sitemap.xml'), origin).href;
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
