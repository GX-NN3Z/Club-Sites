import type { ClubMeta } from '../schemas/club-meta';
import type { SiteMeta } from '../schemas/site-meta';
import type { ImageRef } from '../schemas/assets';
import type {
  ResolvedSeo,
  ResolvedTheme,
  SeoOverride,
  ThemeOverride,
} from '../schemas/page-meta';
import { themeDefaults } from '../schemas/page-meta';

export type PageMetaInput = {
  title?: string;
  /** Entry/page summary; used as the SEO description unless `seo.description` overrides it. */
  summary?: string;
  theme?: ThemeOverride;
  seo?: SeoOverride;
};

export type SeoLayer = 'site' | 'club' | 'page';

export type ResolveOgImage = (ref: ImageRef, layer: SeoLayer) => string;

export function resolveTheme(
  site: SiteMeta,
  club?: ClubMeta,
  page?: PageMetaInput,
): ResolvedTheme {
  return {
    ...themeDefaults,
    ...site.theme,
    ...club?.theme,
    ...page?.theme,
  };
}

export function resolveSeo(args: {
  site: SiteMeta;
  club?: ClubMeta;
  page?: PageMetaInput;
  fallbackTitle?: string;
  /** Resolve the chosen og:image with the scope of the layer it came from. */
  resolveOgImage?: ResolveOgImage;
}): ResolvedSeo {
  const { site, club, page, fallbackTitle, resolveOgImage } = args;

  const rawTitle =
    page?.seo?.title ??
    page?.title ??
    club?.seo?.title ??
    site.seo?.title ??
    fallbackTitle ??
    site.name;

  const title = rawTitle === site.name ? site.name : `${rawTitle} · ${site.name}`;

  const description =
    page?.seo?.description ??
    page?.summary ??
    club?.seo?.description ??
    club?.intro ??
    site.seo?.description ??
    site.description;

  const ogImageEntry: { ref: ImageRef; layer: SeoLayer } | undefined = page?.seo?.ogImage
    ? { ref: page.seo.ogImage, layer: 'page' }
    : club?.seo?.ogImage
      ? { ref: club.seo.ogImage, layer: 'club' }
      : site.seo?.ogImage
        ? { ref: site.seo.ogImage, layer: 'site' }
        : undefined;
  const ogImage = ogImageEntry?.ref;
  const ogImageUrl =
    ogImageEntry && resolveOgImage ? resolveOgImage(ogImageEntry.ref, ogImageEntry.layer) : undefined;

  const noindex =
    page?.seo?.noindex ?? club?.seo?.noindex ?? site.seo?.noindex ?? false;

  return { title, description, ogImage, ogImageUrl, noindex };
}
