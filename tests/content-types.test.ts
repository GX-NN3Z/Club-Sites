import { describe, expect, it } from 'vitest';
import { ENTRY_TYPES, typeRegistryIssues } from '../src/schemas/content-types';

describe('type registry', () => {
  it('has unique directories, URL segments and template names', () => {
    expect(typeRegistryIssues(ENTRY_TYPES)).toEqual([]);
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
