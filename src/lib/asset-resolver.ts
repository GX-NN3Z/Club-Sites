import {
  IMAGE_EXTENSIONS,
  type AssetIndex,
  type AssetRecord,
  type AssetResolverPort,
  type AssetScope,
  type FileRef,
  type ImageRef,
  type ResolvedFile,
  type ResolvedImage,
} from '../schemas/assets';

export type ResolveScope = {
  scope: AssetScope;
  club?: string;
  entryId?: string;
};

export class AssetResolutionError extends Error {
  code: string;
  ref: string;
  looked: string;

  constructor(args: { code: string; message: string; ref: string; looked: string }) {
    super(args.message);
    this.name = 'AssetResolutionError';
    this.code = args.code;
    this.ref = args.ref;
    this.looked = args.looked;
  }
}

function scopeLabel(scope: AssetScope): string {
  if (scope === 'entry') return 'entry private';
  if (scope === 'club') return 'club shared';
  return 'site shared';
}

function parseExternalUrl(src: string, hosts: string[]): ResolvedImage {
  if (/^http:\/\//i.test(src)) {
    throw new AssetResolutionError({
      code: 'ASSET_EXTERNAL_HTTPS_ONLY',
      message: `外链图片必须使用 https："${src}"`,
      ref: src,
      looked: 'external',
    });
  }

  let url: URL;
  try {
    url = new URL(src);
  } catch {
    throw new AssetResolutionError({
      code: 'ASSET_EXTERNAL_URL',
      message: `外链 URL 不合法："${src}"`,
      ref: src,
      looked: 'external',
    });
  }

  if (url.protocol !== 'https:') {
    throw new AssetResolutionError({
      code: 'ASSET_EXTERNAL_HTTPS_ONLY',
      message: `外链图片协议不受支持："${src}"`,
      ref: src,
      looked: 'external',
    });
  }

  if (hosts.length > 0) {
    const hostname = url.hostname.toLowerCase();
    if (!hosts.map((host) => host.toLowerCase()).includes(hostname)) {
      throw new AssetResolutionError({
        code: 'ASSET_EXTERNAL_HOST',
        message: `外链图片 host "${url.hostname}" 不在 site meta 的 externalImageHosts 中`,
        ref: src,
        looked: 'external',
      });
    }
  }

  return {
    kind: 'image',
    src,
    alt: '',
    external: true,
  };
}

function parseLocalRef(
  src: string,
  scope: ResolveScope,
  index: AssetIndex,
  options: { image?: boolean } = {},
): { record: AssetRecord; key: string } {
  if (/^https:\/\//i.test(src)) {
    throw new Error('unreachable');
  }
  if (/^http:\/\//i.test(src)) {
    throw new AssetResolutionError({
      code: 'ASSET_LOCAL_OR_HTTPS',
      message: `本地图片引用不能是 http 链接："${src}"`,
      ref: src,
      looked: 'entry private / club shared / site shared',
    });
  }
  if (src.startsWith('//') || src.startsWith('/') || src.startsWith('data:') || src.startsWith('file:')) {
    throw new AssetResolutionError({
      code: 'ASSET_LOGICAL_NAME',
      message: `资源引用必须是逻辑名或 https 外链："${src}"`,
      ref: src,
      looked: 'entry private / club shared / site shared',
    });
  }
  if (src.includes('\\')) {
    throw new AssetResolutionError({
      code: 'ASSET_PATH_TRAVERSAL',
      message: `资源逻辑名不能包含反斜杠："${src}"`,
      ref: src,
      looked: 'entry private / club shared / site shared',
    });
  }

  let targetScope: AssetScope;
  let logical = src;
  let club = scope.club;
  let entryId = scope.entryId;
  let looked: string;

  if (src.startsWith('club:')) {
    targetScope = 'club';
    logical = src.slice('club:'.length);
    looked = 'club shared';
  } else if (src.startsWith('site:')) {
    targetScope = 'site';
    logical = src.slice('site:'.length);
    looked = 'site shared';
  } else {
    targetScope = 'entry';
    looked = 'entry private';
  }

  if (!logical) {
    throw new AssetResolutionError({
      code: 'ASSET_LOGICAL_NAME',
      message: `资源逻辑名为空："${src}"`,
      ref: src,
      looked,
    });
  }

  if (targetScope === 'entry') {
    if (scope.scope !== 'entry' || !entryId || !club) {
      throw new AssetResolutionError({
        code: 'ASSET_BARE_REF_SCOPE',
        message: `裸资源名 "${src}" 只能用于条目私有层；共享资源必须显式写 club: 或 site:`,
        ref: src,
        looked: 'entry private',
      });
    }
  } else if (targetScope === 'club' && !club) {
    throw new AssetResolutionError({
      code: 'ASSET_CLUB_REQUIRED',
      message: `club: 资源 "${src}" 需要社团上下文`,
      ref: src,
      looked: 'club shared',
    });
  }

  let key: string;
  if (targetScope === 'site') key = `site:${logical}`;
  else if (targetScope === 'club') key = `club:${club}/${logical}`;
  else key = `entry:${club}/${entryId}/${logical}`;

  const record = index.records.get(key);
  if (!record) {
    throw new AssetResolutionError({
      code: 'ASSET_NOT_FOUND',
      message: `资源 "${src}" 不存在（查找层级：${scopeLabel(targetScope)}）`,
      ref: src,
      looked,
    });
  }

  if (options.image !== false) {
    const rawExtension = logical.split('.').pop() ?? '';
    if (
      rawExtension &&
      rawExtension !== rawExtension.toLowerCase() &&
      rawExtension !== rawExtension.toUpperCase()
    ) {
      throw new AssetResolutionError({
        code: 'ASSET_IMAGE_EXTENSION_CASE',
        message: `图片扩展名必须是全小写或全大写："${rawExtension}"`,
        ref: src,
        looked,
      });
    }
    const extension = rawExtension.toLowerCase();
    if (extension && !IMAGE_EXTENSIONS.includes(extension as (typeof IMAGE_EXTENSIONS)[number])) {
      throw new AssetResolutionError({
        code: 'ASSET_IMAGE_EXTENSION',
        message: `图片格式 ".${extension}" 不在白名单中`,
        ref: src,
        looked,
      });
    }
  }

  return { record, key };
}

export type LocatedImage =
  | { external: true }
  | { external: false; record: AssetRecord; key: string };

export function locateImageRef(
  ref: ImageRef,
  scope: ResolveScope,
  index: AssetIndex,
  externalImageHosts: string[],
): LocatedImage {
  if (/^https:\/\//i.test(ref.src)) {
    parseExternalUrl(ref.src, externalImageHosts);
    return { external: true };
  }
  const { record, key } = parseLocalRef(ref.src, scope, index);
  return { external: false, record, key };
}

export function resolveImageRef(
  ref: ImageRef,
  scope: ResolveScope,
  index: AssetIndex,
  externalImageHosts: string[],
): ResolvedImage {
  if (/^https:\/\//i.test(ref.src)) {
    const external = parseExternalUrl(ref.src, externalImageHosts);
    return {
      ...external,
      alt: ref.alt,
      caption: ref.caption,
      width: ref.width,
      height: ref.height,
    };
  }

  const { record } = parseLocalRef(ref.src, scope, index);
  const image = record.image;

  if (!image) {
    throw new AssetResolutionError({
      code: 'ASSET_IMAGE_METADATA',
      message: `本地图片 "${ref.src}" 缺少 Vite 图片元数据；无法优化或渲染。请检查扩展名/路径，或确认图片没有被 _ 规则排除。`,
      ref: ref.src,
      looked: `${scopeLabel(scope.scope)} metadata`,
    });
  }

  return {
    kind: 'image',
    src: image,
    alt: ref.alt,
    caption: ref.caption,
    width: image.width ?? ref.width,
    height: image.height ?? ref.height,
    external: false,
  };
}

export function locateFileRef(
  ref: FileRef,
  scope: ResolveScope,
  index: AssetIndex,
): { record: AssetRecord; key: string } {
  if (/^https?:\/\//i.test(ref.src) || ref.src.startsWith('//')) {
    throw new AssetResolutionError({
      code: 'ASSET_FILE_LOCAL',
      message: `附件只支持本地资源；"${ref.src}" 是外链。视频请使用 videos（外链）。`,
      ref: ref.src,
      looked: 'entry private / club shared / site shared',
    });
  }
  return parseLocalRef(ref.src, scope, index, { image: false });
}

export function resolveFileRef(
  ref: FileRef,
  scope: ResolveScope,
  index: AssetIndex,
): ResolvedFile {
  const { record } = locateFileRef(ref, scope, index);
  // Images are indexed by the image pipeline (imageMetadata) rather than by
  // the attachment URL glob, but an image may still be used as a downloadable
  // file. Fall back to its build-time image URL so the link resolves.
  const url = record.url || record.image?.src;
  if (!url) {
    throw new AssetResolutionError({
      code: 'ASSET_FILE_URL',
      message: `附件 "${ref.src}" 缺少构建期 URL 或图片元数据；无法渲染下载链接。`,
      ref: ref.src,
      looked: `${scopeLabel(scope.scope)} file URL`,
    });
  }
  return { src: url, label: ref.label };
}

/**
 * Structural asset name rules, shared by the asset resolver and the site model
 * preflight so both agree on what is exempt from content reference counting.
 *
 * - club fixed images: `logo.*`, `banner.*`, `default-cover.*` — exact base
 *   name with a single extension, case-insensitive.
 * - club member avatars: `members/<id>.*` — the `members/` prefix is
 *   case-sensitive, the id may contain dots (only the last dot separates the
 *   extension).
 * - site brand: anything under `brand/` (prefix case-insensitive).
 * - site icon: exactly `brand/icon.*` (case-insensitive).
 */
export const CLUB_LOGO_NAME = /^logo\.[^.]+$/i;
export const CLUB_BANNER_NAME = /^banner\.[^.]+$/i;
export const CLUB_DEFAULT_COVER_NAME = /^default-cover\.[^.]+$/i;
export const CLUB_MEMBER_AVATAR_NAME = /^members\/.+\.[^.]+$/;
export const SITE_BRAND_PREFIX = /^brand\//i;
export const SITE_ICON_NAME = /^brand\/icon\.[^.]+$/i;

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Exact `members/<id>.<ext>` pattern for one member id. The id is escaped so
 * dots or regex metacharacters inside it are matched literally; only the last
 * dot is treated as the extension separator.
 */
export function clubMemberAvatarPattern(memberId: string): RegExp {
  return new RegExp(`^members/${escapeRegExp(memberId)}\\.[^.]+$`);
}

export function isStructuralAsset(record: AssetRecord): boolean {
  if (record.scope === 'club') {
    return (
      CLUB_LOGO_NAME.test(record.logical) ||
      CLUB_BANNER_NAME.test(record.logical) ||
      CLUB_DEFAULT_COVER_NAME.test(record.logical) ||
      CLUB_MEMBER_AVATAR_NAME.test(record.logical)
    );
  }
  if (record.scope === 'site') {
    return SITE_BRAND_PREFIX.test(record.logical);
  }
  return false;
}

export class AssetResolver implements AssetResolverPort {
  private readonly index: AssetIndex;
  private readonly scope: ResolveScope;
  private readonly externalImageHosts: string[];

  constructor(args: {
    index: AssetIndex;
    scope: ResolveScope;
    externalImageHosts: string[];
  }) {
    this.index = args.index;
    this.scope = args.scope;
    this.externalImageHosts = args.externalImageHosts;
  }

  resolveImage(ref: ImageRef): ResolvedImage {
    return resolveImageRef(ref, this.scope, this.index, this.externalImageHosts);
  }

  resolveFile(ref: FileRef): ResolvedFile {
    return resolveFileRef(ref, this.scope, this.index);
  }
}
