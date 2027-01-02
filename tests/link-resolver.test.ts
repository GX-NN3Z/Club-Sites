import { describe, expect, it } from 'vitest';
import { resolveLinkTarget } from '../src/lib/link-resolver';
import { createPathPolicy } from '../src/lib/path-policy';
import type { LinkTarget } from '../src/schemas/links';

const model = {
  clubs: [{ slug: 'robotics' }, { slug: 'photography' }],
  entries: [
    { id: 'open-day', slug: 'open-day', club: 'robotics', type: 'activity' as const },
    { id: 'robot-gallery', slug: '图集', club: 'robotics', type: 'gallery' as const },
  ],
};

const policy = createPathPolicy('/');

function resolve(target: LinkTarget, currentClub?: string): string {
  return resolveLinkTarget(model, policy, target, currentClub);
}

describe('link resolver', () => {
  it('resolves site, club, type-list and entry targets', () => {
    expect(resolve({ to: 'site-index' })).toBe('/');
    expect(resolve({ to: 'site-about' })).toBe('/about');
    expect(resolve({ to: 'site-clubs' })).toBe('/clubs');
    expect(resolve({ to: 'club-index', club: 'robotics' })).toBe('/robotics');
    expect(resolve({ to: 'type-list', type: 'activity' }, 'robotics')).toBe('/robotics/activity');
    expect(resolve({ to: 'entry', type: 'activity', id: 'open-day' }, 'robotics')).toBe(
      '/robotics/activity/open-day',
    );
    expect(resolve({ to: 'entry', type: 'gallery', id: 'robot-gallery' }, 'robotics')).toBe(
      '/robotics/gallery/%E5%9B%BE%E9%9B%86',
    );
  });

  it('rejects missing targets and missing clubs', () => {
    expect(() => resolve({ to: 'club-index', club: 'nope' })).toThrow();
    expect(() => resolve({ to: 'type-list', type: 'gallery' }, 'photography')).toThrow();
    expect(() => resolve({ to: 'entry', type: 'activity', id: 'missing' }, 'robotics')).toThrow();
    expect(() => resolve({ to: 'club-index' })).toThrow();
  });

  it('allows external links and rejects unsupported protocols', () => {
    expect(resolve({ to: 'external', href: 'https://example.com/a' })).toBe(
      'https://example.com/a',
    );
    expect(resolve({ to: 'external', href: 'mailto:a@example.com' })).toBe('mailto:a@example.com');
    expect(() => resolve({ to: 'external', href: 'javascript:alert(1)' })).toThrow();
  });
});
