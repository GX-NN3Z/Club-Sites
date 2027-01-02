import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { TYPE_KEYS, typeIsLatest, typeOrdering } from '../schemas/content-types';
import { isTimedEntry } from '../schemas/entries';
import type { ImageRef, ResolvedImage } from '../schemas/assets';
import type { LinkTarget } from '../schemas/links';
import type {
  ClubIndexData,
  ClubSummary,
  ClubView,
  ContentHeading,
  EntryMedia,
  EntrySummary,
  MdxContent,
  PageContext,
  PageServices,
  SiteClubsData,
  SiteIndexData,
  SiteTypeClub,
  SiteTypeGroup,
  SiteView,
  TypeGroup,
  TypeListData,
  ClubAboutData,
} from '../schemas/template-props';
import { createPathPolicy, type PathPolicy } from './path-policy';
import { createLinkResolver } from './link-resolver';
import { AssetResolver } from './asset-resolver';
import { bindComponents } from './bind-components';
import { resolveSeo, resolveTheme, type PageMetaInput } from './meta-resolve';
import { formatSiteDateTime, parseSiteDateTime } from './time';
import type { ClubRecord, EntryRecord, RouteSpec, SiteModel } from './site-model';

export type Registry = {
  siteTemplates: Record<string, AstroComponentFactory>;
  clubTemplates: Record<string, Record<string, AstroComponentFactory>>;
  siteComponents: Record<string, AstroComponentFactory>;
  clubComponents: Record<string, Record<string, AstroComponentFactory>>;
};

export type RenderContent = (
  entry: unknown,
) => Promise<{ Content: MdxContent; headings: ContentHeading[] }>;

export type AssembleDeps = {
  registry: Registry;
  renderContent: RenderContent;
  now: Date;
  base?: string;
};

export type TemplateRegistry = Pick<Registry, 'siteTemplates' | 'clubTemplates'>;

function dateValue(entry: EntryRecord, timeZone: string): number {
  if (typeOrdering(entry.type) !== 'order-then-time' || !isTimedEntry(entry.data)) {
    return Number.NEGATIVE_INFINITY;
  }
  return parseSiteDateTime(entry.data.startAt, timeZone).getTime();
}

function compareOrdered(entries: EntryRecord[], timeZone: string): EntryRecord[] {
  return [...entries].sort((a, b) => {
    const ao = a.data.order ?? Number.MAX_SAFE_INTEGER;
    const bo = b.data.order ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    const ad = dateValue(a, timeZone);
    const bd = dateValue(b, timeZone);
    if (ad !== bd) return bd - ad;
    return a.id.localeCompare(b.id);
  });
}

function compareLatest(entries: EntryRecord[], timeZone: string): EntryRecord[] {
  return [...entries].sort((a, b) => {
    const ad = dateValue(a, timeZone);
    const bd = dateValue(b, timeZone);
    if (ad !== bd) return bd - ad;
    return a.id.localeCompare(b.id);
  });
}

function resolveForScope(
  model: SiteModel,
  scope:
    | { scope: 'entry'; club: string; entryId: string }
    | { scope: 'club'; club: string }
    | { scope: 'site' },
  ref: ImageRef,
): ResolvedImage {
  return new AssetResolver({
    index: model.assets,
    scope,
    externalImageHosts: model.site.externalImageHosts,
  }).resolveImage(ref);
}

function resolveSummaryCover(
  model: SiteModel,
  entry: EntryRecord,
  club: ClubRecord | undefined,
): ResolvedImage | undefined {
  if (entry.data.cover) {
    return resolveForScope(
      model,
      { scope: 'entry', club: entry.club, entryId: entry.id },
      entry.data.cover,
    );
  }
  if (club?.defaultCover) {
    return resolveForScope(model, { scope: 'club', club: club.slug }, club.defaultCover);
  }
  return undefined;
}

function resolveClubImage(
  model: SiteModel,
  club: ClubRecord,
  ref: ImageRef | undefined,
): ResolvedImage | undefined {
  if (!ref) return undefined;
  return resolveForScope(model, { scope: 'club', club: club.slug }, ref);
}

function imageUrl(image: ResolvedImage): string {
  return typeof image.src === 'string' ? image.src : image.src.src;
}

function toPageMeta(
  data: SiteModel['pages'][number]['data'] | undefined,
): PageMetaInput | undefined {
  if (!data) return undefined;
  return { title: data.title, summary: data.summary, theme: data.theme, seo: data.seo };
}

function resolveSeoImage(
  model: SiteModel,
  ref: ImageRef,
  layer: 'site' | 'club' | 'page',
  context: { club?: ClubRecord; entry?: EntryRecord },
): string {
  if (layer === 'site') {
    return imageUrl(resolveForScope(model, { scope: 'site' }, ref));
  }
  if (layer === 'club') {
    if (!context.club) throw new Error('club 层 SEO 图片缺少社团上下文');
    return imageUrl(resolveForScope(model, { scope: 'club', club: context.club.slug }, ref));
  }
  if (context.club && context.entry) {
    return imageUrl(
      resolveForScope(
        model,
        { scope: 'entry', club: context.club.slug, entryId: context.entry.id },
        ref,
      ),
    );
  }
  if (context.club) {
    return imageUrl(resolveForScope(model, { scope: 'club', club: context.club.slug }, ref));
  }
  return imageUrl(resolveForScope(model, { scope: 'site' }, ref));
}

function toSummary(entry: EntryRecord, model: SiteModel, club?: ClubRecord): EntrySummary {
  const base = entry.data;
  const startAt = isTimedEntry(entry.data) ? entry.data.startAt : undefined;
  const authors = 'authors' in base ? base.authors : undefined;
  const summaryClub = club ?? model.clubs.find((item) => item.slug === entry.club);
  const to: LinkTarget = {
    to: 'entry',
    type: entry.type,
    id: entry.id,
    club: entry.club,
  };
  return {
    id: entry.id,
    type: entry.type,
    club: entry.club,
    clubName: summaryClub?.meta.name ?? entry.club,
    title: base.title,
    summary: base.summary,
    cover: resolveSummaryCover(model, entry, club),
    startAt,
    startAtLabel: startAt ? formatSiteDateTime(startAt, model.site.timezone) : undefined,
    order: base.order,
    tags: base.tags,
    authors,
    to,
  };
}

function createSiteView(
  model: SiteModel,
  linkResolver: ReturnType<typeof createLinkResolver>,
): SiteView {
  const icon = model.siteIcon
    ? imageUrl(resolveForScope(model, { scope: 'site' }, model.siteIcon))
    : undefined;
  return {
    name: model.site.name,
    description: model.site.description,
    timezone: model.site.timezone,
    homeHref: linkResolver.resolve({ to: 'site-index' }),
    clubsHref: linkResolver.resolve({ to: 'site-clubs' }),
    icon,
    nav: model.site.nav.flatMap((item) => {
      const href = linkResolver.resolveNav(item.to);
      return href === undefined ? [] : [{ label: item.label, href }];
    }),
    clubs: model.clubs.map((club) => ({
      label: club.meta.name,
      href: linkResolver.resolve({ to: 'club-index', club: club.slug }),
    })),
    footer: model.site.footer,
    externalImageHosts: model.site.externalImageHosts,
  };
}

function createClubView(
  club: ClubRecord,
  linkResolver: ReturnType<typeof createLinkResolver>,
): ClubView {
  return {
    slug: club.slug,
    name: club.meta.name,
    intro: club.meta.intro,
    nav: club.meta.nav.flatMap((item) => {
      const href = linkResolver.resolveNav(item.to, club.slug);
      return href === undefined ? [] : [{ label: item.label, href }];
    }),
    members: club.meta.members,
    links: club.meta.links,
    logo: club.logo,
    banner: club.banner,
    defaultCover: club.defaultCover,
    defaultCoverAlt: club.meta.defaultCoverAlt,
    order: club.meta.order,
  };
}

function mergeComponents(registry: Registry, club?: string): Record<string, AstroComponentFactory> {
  return {
    ...registry.siteComponents,
    ...(club ? (registry.clubComponents[club] ?? {}) : {}),
  };
}

function entryScope(club?: string, entryId?: string) {
  return entryId && club
    ? ({ scope: 'entry', club, entryId } as const)
    : club
      ? ({ scope: 'club', club } as const)
      : ({ scope: 'site' } as const);
}

function resolveEntryMedia(model: SiteModel, entry: EntryRecord): EntryMedia {
  const assets = new AssetResolver({
    index: model.assets,
    scope: { scope: 'entry', club: entry.club, entryId: entry.id },
    externalImageHosts: model.site.externalImageHosts,
  });
  return {
    videos: (entry.data.videos ?? []).map((video) => ({
      src: video.src,
      title: video.title,
      poster: video.poster ? assets.resolveImage(video.poster) : undefined,
    })),
    attachments: (entry.data.attachments ?? []).map((ref) => assets.resolveFile(ref)),
  };
}

export async function assemblePage(
  model: SiteModel,
  route: RouteSpec,
  deps: AssembleDeps,
): Promise<PageContext> {
  const policy: PathPolicy = createPathPolicy(deps.base ?? '/');
  const linkResolver = createLinkResolver(
    {
      clubs: model.clubs.map((club) => ({ slug: club.slug })),
      entries: model.entries
        .filter((entry) => !entry.example)
        .map((entry) => ({
          id: entry.id,
          slug: entry.slug,
          club: entry.club,
          type: entry.type,
        })),
    },
    policy,
  );

  const siteView = createSiteView(model, linkResolver);

  const bind = (args: { club?: string; entryId?: string }) => {
    const scope = entryScope(args.club, args.entryId);
    const assets = new AssetResolver({
      index: model.assets,
      scope,
      externalImageHosts: model.site.externalImageHosts,
    });
    const urls = {
      resolve: (target: LinkTarget) => linkResolver.resolve(target, args.club),
      resolveNav: (target: LinkTarget) => linkResolver.resolveNav(target, args.club),
    };
    const components = bindComponents({
      components: mergeComponents(deps.registry, args.club),
      assets,
      urls,
    });
    return { assets, urls, components };
  };

  async function rendered(
    entry: unknown,
  ): Promise<{ content?: MdxContent; headings: ContentHeading[] }> {
    if (!entry) return { headings: [] };
    const result = await deps.renderContent(entry);
    return { content: result.Content, headings: result.headings ?? [] };
  }

  const baseServices = (bound: ReturnType<typeof bind>): Omit<PageServices, 'theme' | 'seo'> => ({
    site: siteView,
    components: bound.components,
    assets: bound.assets,
    urls: bound.urls,
    now: deps.now,
  });

  if (route.kind === 'site') {
    const page = model.pages.find((item) => item.page === route.page && !item.example);
    const data = page?.data;
    const meta = toPageMeta(data);
    const bound = bind({});
    const theme = resolveTheme(model.site, undefined, meta);
    const seo = resolveSeo({
      site: model.site,
      page: meta,
      fallbackTitle: data?.title ?? model.site.name,
      resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, {}),
    });
    const { content, headings } = await rendered(page?.contentEntry);
    const services = { ...baseServices(bound), theme, seo };
    if (route.page === 'index') {
      const siteData = buildSiteIndexData(model, deps.now, linkResolver);
      return { ...services, kind: 'site', page: 'index', data: siteData, content, headings };
    }
    if (route.page === 'clubs') {
      if (!page) throw new Error('站点页 "clubs" 缺少 MDX 内容');
      const clubsData: SiteClubsData = {
        title: page.data.title,
        summary: page.data.summary,
        clubs: buildClubSummaries(model),
      };
      return {
        ...services,
        kind: 'site',
        page: 'clubs',
        data: clubsData,
        content: page.hasBody ? content : undefined,
        headings,
      };
    }
    if (!content) throw new Error('站点页 "about" 缺少 MDX 内容');
    return { ...services, kind: 'site', page: 'about', content, headings };
  }

  if (route.kind === 'club') {
    const club = model.clubs.find((item) => item.slug === route.club);
    if (!club) throw new Error(`社团 "${route.club}" 不存在`);
    const clubView = createClubView(club, linkResolver);
    const bound = bind({ club: club.slug });
    if (route.page === 'index') {
      const theme = resolveTheme(model.site, club.meta);
      const seo = resolveSeo({
        site: model.site,
        club: club.meta,
        fallbackTitle: club.meta.name,
        resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, { club }),
      });
      return {
        ...baseServices(bound),
        theme,
        seo,
        club: clubView,
        kind: 'club',
        page: 'index',
        data: buildClubIndexData(model, club),
      };
    }
    const aboutPage = model.clubPages.find((page) => page.club === club.slug && !page.example);
    // Optional rich-text about page contributes its own meta; without one the
    // page falls back to the club intro and the `关于 {club}` title.
    const pageMeta: PageMetaInput = {
      title: aboutPage?.data.title,
      summary: aboutPage?.data.summary || club.meta.intro,
      theme: aboutPage?.data.theme,
      seo: aboutPage?.data.seo,
    };
    const theme = resolveTheme(model.site, club.meta, pageMeta);
    const seo = resolveSeo({
      site: model.site,
      club: club.meta,
      page: pageMeta,
      fallbackTitle: `关于 ${club.meta.name}`,
      resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, { club }),
    });
    const { content, headings } = await rendered(aboutPage?.contentEntry);
    const data: ClubAboutData = { members: club.meta.members, links: club.meta.links };
    return {
      ...baseServices(bound),
      theme,
      seo,
      club: clubView,
      kind: 'club',
      page: 'about',
      data,
      content,
      headings,
    };
  }

  if (route.kind === 'type-list') {
    const club = model.clubs.find((item) => item.slug === route.club);
    if (!club) throw new Error(`社团 "${route.club}" 不存在`);
    const clubView = createClubView(club, linkResolver);
    const bound = bind({ club: club.slug });
    const meta = model.types[route.type];
    const entries = compareOrdered(
      model.entries.filter(
        (entry) => !entry.example && entry.club === club.slug && entry.type === route.type,
      ),
      model.site.timezone,
    );
    const theme = resolveTheme(model.site, club.meta);
    // An empty intro string counts as missing so the list intro still acts as
    // the fallback description instead of dropping to the club/page defaults.
    const typeSummary = meta.intro || meta.listIntro;
    const seo = resolveSeo({
      site: model.site,
      club: club.meta,
      page: {
        title: `${club.meta.name}${meta.label}`,
        summary: typeSummary ? `${club.meta.name}：${typeSummary}` : undefined,
      },
      fallbackTitle: meta.label,
      resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, { club }),
    });
    const data: TypeListData = {
      meta,
      entries: entries.map((entry) => toSummary(entry, model, club)),
    };
    return {
      ...baseServices(bound),
      theme,
      seo,
      club: clubView,
      kind: 'type-list',
      type: route.type,
      data,
    };
  }

  if (route.kind === 'not-found') {
    const bound = bind({});
    const theme = resolveTheme(model.site);
    const seo = resolveSeo({
      site: model.site,
      fallbackTitle: '页面不存在',
      resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, {}),
    });
    return {
      ...baseServices(bound),
      theme,
      seo: { ...seo, noindex: true },
      kind: 'not-found',
    };
  }

  const club = model.clubs.find((item) => item.slug === route.club);
  if (!club) throw new Error(`社团 "${route.club}" 不存在`);
  const entry = model.entries.find(
    (item) =>
      !item.example && item.club === club.slug && item.type === route.type && item.id === route.id,
  );
  if (!entry) throw new Error(`条目 "${route.id}" 不存在`);
  const clubView = createClubView(club, linkResolver);
  const bound = bind({ club: club.slug, entryId: entry.id });
  const theme = resolveTheme(model.site, club.meta, entry.data);
  const seo = resolveSeo({
    site: model.site,
    club: club.meta,
    page: {
      title: entry.data.title,
      summary: entry.data.summary,
      theme: entry.data.theme,
      seo: entry.data.seo,
    },
    fallbackTitle: entry.data.title,
    resolveOgImage: (ref, layer) => resolveSeoImage(model, ref, layer, { club, entry }),
  });
  const { content, headings } = await rendered(entry.contentEntry);
  const media = resolveEntryMedia(model, entry);
  return {
    ...baseServices(bound),
    theme,
    seo,
    club: clubView,
    kind: 'entry',
    entry: entry.data,
    content,
    headings,
    media,
  };
}

function buildSiteIndexData(
  model: SiteModel,
  nowDate: Date,
  linkResolver: ReturnType<typeof createLinkResolver>,
): SiteIndexData {
  const clubs = buildClubSummaries(model);

  const events = model.entries.filter((entry) => !entry.example && isTimedEntry(entry.data));
  const now = nowDate.getTime();
  const upcoming: EntryRecord[] = [];
  const recentPast: EntryRecord[] = [];

  for (const entry of events) {
    const time = dateValue(entry, model.site.timezone);
    if (time >= now) upcoming.push(entry);
    else recentPast.push(entry);
  }

  upcoming.sort((a, b) => dateValue(a, model.site.timezone) - dateValue(b, model.site.timezone));
  recentPast.sort((a, b) => dateValue(b, model.site.timezone) - dateValue(a, model.site.timezone));

  const bySlug = new Map(model.clubs.map((club) => [club.slug, club]));

  const byType: SiteTypeGroup[] = TYPE_KEYS.map((type) => ({
    type,
    meta: model.types[type],
    clubs: model.clubs.flatMap((club) => {
      const hasEntries = model.entries.some(
        (entry) => !entry.example && entry.club === club.slug && entry.type === type,
      );
      if (!hasEntries) return [];
      return [
        {
          label: club.meta.name,
          href: linkResolver.resolve({ to: 'type-list', type, club: club.slug }),
          logo: resolveClubImage(model, club, club.logo),
        } satisfies SiteTypeClub,
      ];
    }),
  }));

  return {
    clubs,
    upcoming: upcoming.map((entry) => toSummary(entry, model, bySlug.get(entry.club))),
    recentPast: recentPast.map((entry) => toSummary(entry, model, bySlug.get(entry.club))),
    byType,
  };
}

function buildClubSummaries(model: SiteModel): ClubSummary[] {
  const countsByClubType = new Map<string, number>();
  for (const entry of model.entries) {
    if (entry.example) continue;
    const key = `${entry.club}|${entry.type}`;
    countsByClubType.set(key, (countsByClubType.get(key) ?? 0) + 1);
  }

  return model.clubs.map((club) => ({
    slug: club.slug,
    name: club.meta.name,
    intro: club.meta.intro,
    logo: resolveClubImage(model, club, club.logo),
    defaultCover: resolveClubImage(model, club, club.defaultCover),
    theme: resolveTheme(model.site, club.meta),
    typeCounts: TYPE_KEYS.flatMap((type) => {
      const count = countsByClubType.get(`${club.slug}|${type}`) ?? 0;
      return count > 0 ? [{ type, label: model.types[type].label, count }] : [];
    }),
    to: { to: 'club-index', club: club.slug },
  }));
}

function buildClubIndexData(model: SiteModel, club: ClubRecord): ClubIndexData {
  const entries = model.entries.filter((entry) => !entry.example && entry.club === club.slug);
  const featured = compareOrdered(entries, model.site.timezone).map((entry) =>
    toSummary(entry, model, club),
  );
  const latest = compareLatest(
    entries.filter((entry) => typeIsLatest(entry.type)),
    model.site.timezone,
  ).map((entry) => toSummary(entry, model, club));

  const byType: TypeGroup[] = TYPE_KEYS.flatMap((type) => {
    const list = entries.filter((entry) => entry.type === type);
    if (list.length === 0) return [];
    return [
      {
        type,
        meta: model.types[type],
        entries: compareOrdered(list, model.site.timezone).map((entry) =>
          toSummary(entry, model, club),
        ),
        to: { to: 'type-list', type, club: club.slug },
      } satisfies TypeGroup,
    ];
  });

  return { featured, latest, byType };
}

export function getCatchAllRoutes(model: SiteModel): RouteSpec[] {
  return model.routes.filter((route) => route.kind !== 'site' && route.kind !== 'not-found');
}

export function getTemplate(registry: TemplateRegistry, route: RouteSpec): AstroComponentFactory {
  if (route.kind === 'site' || route.kind === 'not-found') {
    const template = registry.siteTemplates[route.template];
    if (!template) throw new Error(`缺少模板 "${route.template}"`);
    return template;
  }

  const clubTemplates = registry.clubTemplates[route.club] ?? {};
  const template = clubTemplates[route.template] ?? registry.siteTemplates[route.template];
  if (!template) throw new Error(`缺少模板 "${route.template}"`);
  return template;
}
