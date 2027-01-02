import { describe, expect, it } from 'vitest';
import {
  assertSlug,
  assertTypeRegistryEntry,
  createPathPolicy,
  isReservedClubSlug,
  isReservedTypeUrlSegment,
  normalizeSlug,
  PathPolicyError,
} from '../src/lib/path-policy';

describe('path policy', () => {
  it('normalizes ASCII case and keeps Unicode slugs', () => {
    expect(normalizeSlug('Open-Day')).toBe('open-day');
    // NFC normalization only; no surrounding-whitespace trimming.
    expect(normalizeSlug('Cafe\u0301')).toBe('café');
    expect(normalizeSlug(' open-day ')).toBe(' open-day ');
    expect(assertSlug('开放日', { label: 'slug' })).toBe('开放日');
  });

  it('accepts Unicode letters/digits plus -, _ and . without leading . or _', () => {
    expect(assertSlug('Open-Day', { label: 'slug' })).toBe('open-day');
    expect(assertSlug('2027.open-day', { label: 'slug' })).toBe('2027.open-day');
    expect(assertSlug('-foo', { label: 'slug' })).toBe('-foo');
    expect(assertSlug('photo..png', { label: 'slug' })).toBe('photo..png');
    expect(assertSlug('a_b', { label: 'slug' })).toBe('a_b');
    // A slug made only of hyphens is not forbidden by DESIGN §3.3.
    expect(assertSlug('-', { label: 'slug' })).toBe('-');
    expect(assertSlug('--', { label: 'slug' })).toBe('--');
  });

  it('rejects paths, whitespace, control characters, prefixes and reserved club slugs', () => {
    const invalid = [
      '',
      ' ',
      ' open-day ',
      'open-day ',
      ' open-day',
      'open day',
      'open\tday',
      'open\nday',
      'a/b',
      'a\\b',
      '_draft',
      '$',
      '..',
      '.',
      '.hidden',
      'a\u0000b',
      'a\u200Bb',
    ];
    for (const slug of invalid) {
      expect(() => assertSlug(slug, { label: 'slug' }), JSON.stringify(slug)).toThrow(
        PathPolicyError,
      );
    }
    expect(() => assertSlug('about', { label: 'club', reserved: true })).toThrow(PathPolicyError);
  });

  it('builds encoded hrefs and handles base paths', () => {
    const root = createPathPolicy('/');
    expect(root.siteClubs()).toBe('/clubs');
    expect(root.entry('robotics', 'activity', '开放日')).toBe(
      '/robotics/activity/%E5%BC%80%E6%94%BE%E6%97%A5',
    );
    const base = createPathPolicy('/site/');
    expect(base.siteClubs()).toBe('/site/clubs');
    expect(base.clubAbout('robotics')).toBe('/site/robotics/about');
  });

  it('reserves top-level static route names as club slugs but allows them for entries', () => {
    for (const name of ['sitemap.xml', 'robots.txt']) {
      expect(isReservedClubSlug(name)).toBe(true);
      expect(() => assertSlug(name, { label: 'club', reserved: true })).toThrow(PathPolicyError);
      expect(() => assertSlug(name, { label: 'club', reserved: true })).toThrow('是保留字');
      // Reservation is checked after normalization (ASCII case folding).
      expect(() => assertSlug(name.toUpperCase(), { label: 'club', reserved: true })).toThrow(
        '是保留字',
      );
      // Entry ids and slugs are not reserved, so content may keep these names.
      expect(assertSlug(name, { label: 'entry id', reserved: false })).toBe(name);
      expect(assertSlug(name, { label: 'entry slug' })).toBe(name);
    }
    expect(isReservedClubSlug('about')).toBe(true);
    expect(isReservedClubSlug('clubs')).toBe(true);
    expect(() => assertSlug('clubs', { label: 'club', reserved: true })).toThrow('是保留字');
    expect(assertSlug('clubs', { label: 'entry slug' })).toBe('clubs');
    // `index` was verified to build and is intentionally not reserved for clubs.
    expect(isReservedClubSlug('index')).toBe(false);
    expect(assertSlug('index', { label: 'club', reserved: true })).toBe('index');
  });

  it('reserves 404 and root HTML file names while keeping index allowed for clubs', () => {
    for (const name of ['404', 'index.html', '404.html']) {
      expect(isReservedClubSlug(name)).toBe(true);
      expect(isReservedTypeUrlSegment(name)).toBe(true);
      expect(() => assertSlug(name, { label: 'club', reserved: true })).toThrow(PathPolicyError);
      expect(() => assertSlug(name, { label: 'club', reserved: true })).toThrow('是保留字');
      expect(() => assertTypeRegistryEntry('activity', name, 'activity')).toThrow(PathPolicyError);
      // Entry ids and slugs are not reserved, so content may keep these names.
      expect(assertSlug(name, { label: 'entry id', reserved: false })).toBe(name);
      expect(assertSlug(name, { label: 'entry slug' })).toBe(name);
    }
    // Reservation is checked after ASCII case folding.
    expect(() => assertSlug('404.HTML', { label: 'club', reserved: true })).toThrow('是保留字');
    // `index` remains a valid club slug (the repository build accepts it).
    expect(isReservedClubSlug('index')).toBe(false);
    expect(assertSlug('index', { label: 'club', reserved: true })).toBe('index');
  });

  it('reserves type key index and type URL segment about', () => {
    expect(() => assertTypeRegistryEntry('activity', 'about', 'activity')).toThrow(PathPolicyError);
    expect(() => assertTypeRegistryEntry('activity', 'activity', 'index')).toThrow(PathPolicyError);
    expect(() => assertTypeRegistryEntry('activity', 'index', 'activity')).toThrow(PathPolicyError);
    // `index` is reserved for type keys/URL segments, not for club slugs.
    expect(assertSlug('index', { label: 'club', reserved: true })).toBe('index');
  });
});
