import { describe, expect, it } from 'vitest';
import {
  ENTRY_TYPES,
  TYPE_KEYS,
  typeHasBody,
  typeIsLatest,
  typeIsTimed,
  typeOrdering,
  typeRegistryIssues,
} from '../src/schemas/content-types';

describe('type registry', () => {
  it('has unique directories, URL segments and template names', () => {
    expect(typeRegistryIssues(ENTRY_TYPES)).toEqual([]);
  });

  it('keeps the workshop key, route and templates while making it a non-timed body type', () => {
    expect(TYPE_KEYS).toEqual(['activity', 'workshop', 'gallery']);
    expect(ENTRY_TYPES.workshop).toMatchObject({
      dir: 'workshops',
      urlSegment: 'workshop',
      format: 'mdx',
      detailTemplate: 'club_workshop',
      listTemplate: 'club_workshop_index',
      capabilities: {
        timed: false,
        hasBody: true,
        latest: false,
        ordering: 'order',
      },
    });
    expect(typeIsTimed('workshop')).toBe(false);
    expect(typeHasBody('workshop')).toBe(true);
    expect(typeIsLatest('workshop')).toBe(false);
    expect(typeOrdering('workshop')).toBe('order');
  });

  it('keeps activity timed and latest while gallery stays body-less', () => {
    expect(typeIsTimed('activity')).toBe(true);
    expect(typeHasBody('activity')).toBe(true);
    expect(typeIsLatest('activity')).toBe(true);
    expect(typeOrdering('activity')).toBe('order-then-time');
    expect(typeIsTimed('gallery')).toBe(false);
    expect(typeHasBody('gallery')).toBe(false);
    expect(typeIsLatest('gallery')).toBe(false);
    expect(typeOrdering('gallery')).toBe('order');
  });

  it('reports cross-type collisions', () => {
    const issues = typeRegistryIssues({
      a: { dir: 'same', urlSegment: 'same', detailTemplate: 'detail', listTemplate: 'list' },
      b: { dir: 'same', urlSegment: 'same', detailTemplate: 'detail', listTemplate: 'list' },
    });
    expect(issues.length).toBeGreaterThanOrEqual(4);
    expect(issues.some((issue) => issue.includes('目录'))).toBe(true);
    expect(issues.some((issue) => issue.includes('URL 段'))).toBe(true);
    expect(issues.some((issue) => issue.includes('模板'))).toBe(true);
  });
});
