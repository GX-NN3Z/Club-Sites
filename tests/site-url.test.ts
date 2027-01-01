import { describe, expect, it } from 'vitest';
import { resolveSiteUrl } from '../src/lib/site-url';

describe('resolveSiteUrl', () => {
  it('defaults to https://example.com when SITE_URL is unset, empty or whitespace', () => {
    expect(resolveSiteUrl({})).toBe('https://example.com');
    expect(resolveSiteUrl({ SITE_URL: '' })).toBe('https://example.com');
    expect(resolveSiteUrl({ SITE_URL: '   \t\n ' })).toBe('https://example.com');
  });

  it('accepts http/https URLs and returns the normalized URL.href', () => {
    expect(resolveSiteUrl({ SITE_URL: 'https://example.org' })).toBe('https://example.org/');
    expect(resolveSiteUrl({ SITE_URL: 'http://example.org' })).toBe('http://example.org/');
    expect(resolveSiteUrl({ SITE_URL: 'https://example.org/path' })).toBe(
      'https://example.org/path',
    );
    // Surrounding whitespace on an otherwise valid value is ignored.
    expect(resolveSiteUrl({ SITE_URL: '  https://example.org/base  ' })).toBe(
      'https://example.org/base',
    );
  });

  it('prepends https:// to bare hosts, including paths and ports', () => {
    expect(resolveSiteUrl({ SITE_URL: 'example.org' })).toBe('https://example.org/');
    expect(resolveSiteUrl({ SITE_URL: 'example.org/base' })).toBe('https://example.org/base');
    expect(resolveSiteUrl({ SITE_URL: 'example.org:8080' })).toBe('https://example.org:8080/');
  });

  it('rejects non-http protocols and invalid URL strings with a SITE_URL message', () => {
    const rejected = [
      'ftp://example.org',
      'mailto:user@example.org',
      'not a url',
      'http://',
      'https://exa mple.org',
      '://bad',
    ];
    for (const value of rejected) {
      expect(() => resolveSiteUrl({ SITE_URL: value }), JSON.stringify(value)).toThrow(
        /SITE_URL/,
      );
    }
  });
});
