import { describe, expect, it } from 'vitest';
import {
  assertSlug,
  assertTypeRegistryEntry,
  createPathPolicy,
  normalizeSlug,
  PathPolicyError,
} from '../src/lib/path-policy';

describe('path policy', () => {
  it('normalizes ASCII case and keeps Unicode slugs', () => {
    expect(normalizeSlug('Open-Day')).toBe('open-day');
    expect(assertSlug('开放日', { label: 'slug' })).toBe('开放日');
  });

  it('rejects paths, underscore prefixes and reserved club slugs', () => {
    expect(() => assertSlug('a/b', { label: 'slug' })).toThrow(PathPolicyError);
    expect(() => assertSlug('_draft', { label: 'slug' })).toThrow(PathPolicyError);
    expect(() => assertSlug('about', { label: 'club', reserved: true })).toThrow(PathPolicyError);
  });

  it('builds encoded hrefs and handles base paths', () => {
    const root = createPathPolicy('/');
    expect(root.entry('robotics', 'activity', '开放日')).toBe(
      '/robotics/activity/%E5%BC%80%E6%94%BE%E6%97%A5',
    );
    const base = createPathPolicy('/site/');
    expect(base.clubAbout('robotics')).toBe('/site/robotics/about');
  });

  it('reserves type key index and type URL segment about', () => {
    expect(() => assertTypeRegistryEntry('activity', 'about', 'activity')).toThrow(PathPolicyError);
    expect(() => assertTypeRegistryEntry('activity', 'activity', 'index')).toThrow(PathPolicyError);
    expect(() => assertTypeRegistryEntry('activity', 'index', 'activity')).toThrow(PathPolicyError);
    // `index` is reserved for type keys/URL segments, not for club slugs.
    expect(assertSlug('index', { label: 'club', reserved: true })).toBe('index');
  });
});
