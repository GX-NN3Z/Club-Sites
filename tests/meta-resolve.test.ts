import { describe, expect, it } from 'vitest';
import { resolveSeo, resolveTheme } from '../src/lib/meta-resolve';
import type { SiteMeta } from '../src/schemas/site-meta';
import type { ClubMeta } from '../src/schemas/club-meta';

const site: SiteMeta = {
  name: '站点',
  description: '站点描述',
  timezone: 'Asia/Shanghai',
  theme: { primary: '#111111', accent: '#222222', background: '#333333', surface: '#444444', text: '#555555', muted: '#666666' },
  nav: [],
  externalImageHosts: [],
};

const club: ClubMeta = {
  name: '机器人社',
  intro: '社团简介',
  theme: { primary: '#abcdef' },
  nav: [],
  members: [],
  links: [],
};

describe('meta resolution', () => {
  it('merges theme site → club → entry/page', () => {
    expect(resolveTheme(site, club, { theme: { primary: '#000000' } }).primary).toBe('#000000');
    expect(resolveTheme(site, club).primary).toBe('#abcdef');
    expect(resolveTheme(site).primary).toBe('#111111');
    expect(resolveTheme(site, club).accent).toBe('#222222');
  });

  it('resolves SEO title with page > club > site defaults', () => {
    const clubWithSeo: ClubMeta = { ...club, seo: { title: '社团 SEO' } };
    const siteWithSeo: SiteMeta = { ...site, seo: { title: '站点 SEO' } };
    expect(resolveSeo({ site, club, page: { seo: { title: '条目 SEO' }, title: '条目' } }).title).toBe('条目 SEO · 站点');
    expect(resolveSeo({ site, club, page: { title: '条目' } }).title).toBe('条目 · 站点');
    expect(resolveSeo({ site, club: clubWithSeo, fallbackTitle: '列表' }).title).toBe('社团 SEO · 站点');
    expect(resolveSeo({ site: siteWithSeo, fallbackTitle: '列表' }).title).toBe('站点 SEO · 站点');
    expect(resolveSeo({ site, fallbackTitle: '站点' }).title).toBe('站点');
  });

  it('inherits description and noindex through the same chain', () => {
    const resolved = resolveSeo({
      site,
      club,
      page: { summary: '页面描述', seo: { noindex: true } },
    });
    expect(resolved.description).toBe('页面描述');
    expect(resolved.noindex).toBe(true);
    expect(resolveSeo({ site, club }).description).toBe('社团简介');
    expect(resolveSeo({ site }).description).toBe('站点描述');
  });

  it('prefers seo.description over the page summary and falls back through seo layers', () => {
    expect(
      resolveSeo({
        site,
        club,
        page: { summary: '页面摘要', seo: { description: '页面 SEO 描述' } },
      }).description,
    ).toBe('页面 SEO 描述');

    expect(resolveSeo({ site, club, page: { summary: '页面摘要' } }).description).toBe(
      '页面摘要',
    );

    const clubWithSeo: ClubMeta = { ...club, seo: { description: '社团 SEO 描述' } };
    expect(resolveSeo({ site, club: clubWithSeo }).description).toBe('社团 SEO 描述');

    const siteWithSeo: SiteMeta = { ...site, seo: { description: '站点 SEO 描述' } };
    expect(resolveSeo({ site: siteWithSeo }).description).toBe('站点 SEO 描述');
  });

  it('resolves og:image from the layer that supplied it', () => {
    const layers: string[] = [];
    const siteWithImage: SiteMeta = {
      ...site,
      seo: { ogImage: { src: 'site:brand/icon.svg', alt: '站点' } },
    };
    const clubWithImage: ClubMeta = {
      ...club,
      seo: { ogImage: { src: 'club:cover.png', alt: '社团' } },
    };
    const resolved = resolveSeo({
      site: siteWithImage,
      club: clubWithImage,
      page: { seo: { ogImage: { src: 'cover.png', alt: '页面' } } },
      resolveOgImage: (ref, layer) => {
        layers.push(layer);
        return `resolved:${ref.src}`;
      },
    });
    expect(resolved.ogImageUrl).toBe('resolved:cover.png');
    expect(layers).toEqual(['page']);

    expect(
      resolveSeo({
        site: siteWithImage,
        club: clubWithImage,
        resolveOgImage: (ref) => `resolved:${ref.src}`,
      }).ogImageUrl,
    ).toBe('resolved:club:cover.png');

    expect(
      resolveSeo({
        site: siteWithImage,
        resolveOgImage: (ref) => `resolved:${ref.src}`,
      }).ogImageUrl,
    ).toBe('resolved:site:brand/icon.svg');
  });
});
