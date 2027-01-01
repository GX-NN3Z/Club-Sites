import { describe, expect, it } from 'vitest';
import {
  AssetResolutionError,
  isStructuralAsset,
  resolveFileRef,
  resolveImageRef,
} from '../src/lib/asset-resolver';
import type { AssetIndex } from '../src/schemas/assets';

const assets: AssetIndex = {
  files: [
    {
      key: 'entry:robotics/open-day/cover.png',
      filePath: 'src/clubs/robotics/content/assets/entries/open-day/cover.png',
      scope: 'entry',
      club: 'robotics',
      entryId: 'open-day',
      logical: 'cover.png',
      bytes: 100,
      image: { src: '/_astro/cover.webp', width: 640, height: 360, format: 'webp' } as any,
    },
    {
      key: 'club:robotics/logo.svg',
      filePath: 'src/clubs/robotics/content/assets/shared/logo.svg',
      scope: 'club',
      club: 'robotics',
      logical: 'logo.svg',
      bytes: 100,
      image: { src: '/_astro/logo.svg', width: 128, height: 128, format: 'svg' } as any,
    },
    {
      key: 'entry:robotics/shared/cover.png',
      filePath: 'src/clubs/robotics/content/assets/entries/shared/cover.png',
      scope: 'entry',
      club: 'robotics',
      entryId: 'shared',
      logical: 'cover.png',
      bytes: 100,
      image: { src: '/_astro/shared-cover.webp', width: 640, height: 360, format: 'webp' } as any,
    },
    {
      key: 'club:robotics/logo.png',
      filePath: 'src/clubs/robotics/content/assets/shared/logo.png',
      scope: 'club',
      club: 'robotics',
      logical: 'logo.png',
      bytes: 100,
      image: { src: '/_astro/logo-png.webp', width: 128, height: 128, format: 'webp' } as any,
    },
    {
      key: 'site:images/site.png',
      filePath: 'src/site/content/assets/images/site.png',
      scope: 'site',
      logical: 'images/site.png',
      bytes: 100,
      image: { src: '/_astro/site.webp', width: 640, height: 360, format: 'webp' } as any,
    },
    {
      key: 'entry:robotics/open-day/agenda.pdf',
      filePath: 'src/clubs/robotics/content/assets/entries/open-day/agenda.pdf',
      scope: 'entry',
      club: 'robotics',
      entryId: 'open-day',
      logical: 'agenda.pdf',
      bytes: 100,
      url: '/_astro/agenda.pdf',
    },
    {
      key: 'entry:robotics/open-day/Cover.Png',
      filePath: 'src/clubs/robotics/content/assets/entries/open-day/Cover.Png',
      scope: 'entry',
      club: 'robotics',
      entryId: 'open-day',
      logical: 'Cover.Png',
      bytes: 100,
      image: { src: '/_astro/Cover.Png', width: 640, height: 360, format: 'png' } as any,
    },
    {
      key: 'entry:robotics/open-day/photo..png',
      filePath: 'src/clubs/robotics/content/assets/entries/open-day/photo..png',
      scope: 'entry',
      club: 'robotics',
      entryId: 'open-day',
      logical: 'photo..png',
      bytes: 100,
      image: { src: '/_astro/photo..png', width: 640, height: 360, format: 'png' } as any,
    },
    {
      key: 'entry:robotics/open-day/manifest.json',
      filePath: 'src/clubs/robotics/content/assets/entries/open-day/manifest.json',
      scope: 'entry',
      club: 'robotics',
      entryId: 'open-day',
      logical: 'manifest.json',
      bytes: 100,
    },
  ],
  records: new Map(),
};
assets.records = new Map(assets.files.map((record) => [record.key, record]));

const entryScope = { scope: 'entry' as const, club: 'robotics', entryId: 'open-day' };
const hosts: string[] = [];

describe('asset resolution', () => {
  it('resolves bare names only from the entry private layer', () => {
    expect(resolveImageRef({ src: 'cover.png', alt: 'cover' }, entryScope, assets, hosts).alt).toBe('cover');
    expect(() => resolveImageRef({ src: 'logo.svg', alt: 'logo' }, entryScope, assets, hosts)).toThrow(
      AssetResolutionError,
    );
  });

  it('resolves club: and site: explicitly', () => {
    expect(resolveImageRef({ src: 'club:logo.svg', alt: 'logo' }, entryScope, assets, hosts).alt).toBe('logo');
    expect(resolveImageRef({ src: 'site:images/site.png', alt: 'site' }, { scope: 'site' }, assets, hosts).alt).toBe('site');
  });

  it('keeps an entry id "shared" separate from the club shared layer', () => {
    const resolved = resolveImageRef(
      { src: 'cover.png', alt: 'cover' },
      { scope: 'entry', club: 'robotics', entryId: 'shared' },
      assets,
      hosts,
    );
    expect(resolved.alt).toBe('cover');
    expect((resolved.src as any).src).toBe('/_astro/shared-cover.webp');
  });

  it('rejects bare refs outside an entry scope', () => {
    expect(() => resolveImageRef({ src: 'cover.png', alt: 'cover' }, { scope: 'club', club: 'robotics' }, assets, hosts)).toThrow(
      AssetResolutionError,
    );
  });

  it('supports https external images and rejects http', () => {
    const external = resolveImageRef({ src: 'https://example.com/a.png', alt: 'A' }, entryScope, assets, hosts);
    expect(external.external).toBe(true);
    expect(external.src).toBe('https://example.com/a.png');
    expect(() => resolveImageRef({ src: 'http://example.com/a.png', alt: 'A' }, entryScope, assets, hosts)).toThrow(
      AssetResolutionError,
    );
  });

  it('enforces the optional host allowlist', () => {
    expect(() =>
      resolveImageRef({ src: 'https://evil.example/a.png', alt: 'A' }, entryScope, assets, ['example.com']),
    ).toThrow(AssetResolutionError);
    expect(
      resolveImageRef({ src: 'https://example.com/a.png', alt: 'A' }, entryScope, assets, ['example.com']).external,
    ).toBe(true);
  });

  it('fails rather than emitting a bad path when local image metadata is missing', () => {
    const index: AssetIndex = {
      files: [
        {
          key: 'entry:robotics/open-day/extra.png',
          filePath: 'src/clubs/robotics/content/assets/entries/open-day/extra.png',
          scope: 'entry',
          club: 'robotics',
          entryId: 'open-day',
          logical: 'extra.png',
          bytes: 100,
        },
      ],
      records: new Map(),
    };
    index.records = new Map(index.files.map((record) => [record.key, record]));
    expect(() =>
      resolveImageRef({ src: 'extra.png', alt: 'extra' }, entryScope, index, hosts),
    ).toThrow(AssetResolutionError);
  });

  it('treats structural assets as exempt from content reference counting', () => {
    expect(isStructuralAsset(assets.files[1])).toBe(true);
    expect(isStructuralAsset(assets.files[0])).toBe(false);
  });

  it('resolves local attachments and rejects external attachment URLs', () => {
    expect(
      resolveFileRef({ src: 'agenda.pdf', label: '日程' }, entryScope, assets),
    ).toEqual({ src: '/_astro/agenda.pdf', label: '日程' });
    expect(() =>
      resolveFileRef({ src: 'https://example.com/a.pdf' }, entryScope, assets),
    ).toThrow(AssetResolutionError);
    expect(() =>
      resolveFileRef({ src: 'missing.pdf' }, entryScope, assets),
    ).toThrow(AssetResolutionError);
  });

  it('falls back to the image URL when an image is used as an attachment', () => {
    // cover.png has image metadata but no attachment URL (images are excluded
    // from the attachment URL glob); it must still be downloadable.
    expect(resolveFileRef({ src: 'cover.png', label: '封面' }, entryScope, assets)).toEqual({
      src: '/_astro/cover.webp',
      label: '封面',
    });
  });

  it('reports ASSET_FILE_URL when an attachment has neither URL nor image metadata', () => {
    try {
      resolveFileRef({ src: 'manifest.json' }, entryScope, assets);
      throw new Error('expected resolution to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(AssetResolutionError);
      expect((error as AssetResolutionError).code).toBe('ASSET_FILE_URL');
    }
  });

  it('accepts all-lowercase or all-uppercase image extensions but rejects mixed case', () => {
    expect(() =>
      resolveImageRef({ src: 'Cover.Png', alt: '混合大小写' }, entryScope, assets, hosts),
    ).toThrow(AssetResolutionError);
  });

  it('treats dots inside a logical name as literal characters, not traversal', () => {
    const resolved = resolveImageRef(
      { src: 'photo..png', alt: '双点文件名' },
      entryScope,
      assets,
      hosts,
    );
    expect((resolved.src as any).src).toBe('/_astro/photo..png');

    // `../x` is still rejected, but because the logical name is missing, not
    // because it is treated as a filesystem path.
    try {
      resolveImageRef({ src: '../x', alt: '穿越尝试' }, entryScope, assets, hosts);
      throw new Error('expected resolution to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(AssetResolutionError);
      expect((error as AssetResolutionError).code).toBe('ASSET_NOT_FOUND');
    }

    // Backslashes and absolute paths remain invalid logical names.
    expect(() =>
      resolveImageRef({ src: 'a\\b.png', alt: '反斜杠' }, entryScope, assets, hosts),
    ).toThrow(AssetResolutionError);
    expect(() =>
      resolveImageRef({ src: '/etc/passwd', alt: '绝对路径' }, entryScope, assets, hosts),
    ).toThrow(AssetResolutionError);
  });

  it('classifies structural assets with exact names and case rules', () => {
    const record = (scope: 'club' | 'site' | 'entry', logical: string) =>
      ({
        key: `${scope}:${logical}`,
        filePath: logical,
        scope,
        logical,
        bytes: 100,
      }) as any;

    expect(isStructuralAsset(record('club', 'logo.png'))).toBe(true);
    expect(isStructuralAsset(record('club', 'Logo.PNG'))).toBe(true);
    expect(isStructuralAsset(record('club', 'banner.jpg'))).toBe(true);
    expect(isStructuralAsset(record('club', 'default-cover.webp'))).toBe(true);
    expect(isStructuralAsset(record('club', 'members/alice.png'))).toBe(true);
    expect(isStructuralAsset(record('club', 'members/a.b.png'))).toBe(true);
    expect(isStructuralAsset(record('club', 'logo.old.png'))).toBe(false);
    expect(isStructuralAsset(record('club', 'Members/alice.png'))).toBe(false);
    expect(isStructuralAsset(record('club', 'members/'))).toBe(false);

    expect(isStructuralAsset(record('site', 'brand/icon.png'))).toBe(true);
    expect(isStructuralAsset(record('site', 'Brand/icon.png'))).toBe(true);
    expect(isStructuralAsset(record('site', 'Brand/sub/anything.txt'))).toBe(true);
    expect(isStructuralAsset(record('site', 'brands/icon.png'))).toBe(false);
    expect(isStructuralAsset(record('site', 'images/brand/icon.png'))).toBe(false);
    expect(isStructuralAsset(record('entry', 'logo.png'))).toBe(false);
  });
});
