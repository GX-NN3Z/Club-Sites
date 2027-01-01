import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const skillsRoot = join(repoRoot, '.agents/skills');
const expectedSkills = [
  'add-component',
  'add-content-type',
  'club-site',
  'create-content',
  'manage-clubs-and-entries',
];
const kebabCase = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readSkill(name: string): { data: Record<string, unknown>; body: string } {
  const file = join(skillsRoot, name, 'SKILL.md');
  const text = readFileSync(file, 'utf8');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw new Error(`${file} is missing YAML frontmatter`);
  const parsed = parse(match[1]);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${file} frontmatter is not a mapping`);
  }
  return { data: parsed as Record<string, unknown>, body: text.slice(match[0].length) };
}

describe('repository agent skills', () => {
  it('ships exactly the expected skill bundles', () => {
    const entries = readdirSync(skillsRoot, { withFileTypes: true });
    expect(entries.every((entry) => entry.isDirectory())).toBe(true);
    expect(entries.map((entry) => entry.name).sort()).toEqual(expectedSkills);
    for (const name of expectedSkills) {
      expect(existsSync(join(skillsRoot, name, 'SKILL.md'))).toBe(true);
    }
  });

  it('declares valid frontmatter for every skill', () => {
    for (const name of expectedSkills) {
      const { data } = readSkill(name);
      expect(data.name).toBe(name);
      expect(kebabCase.test(String(data.name))).toBe(true);
      expect(typeof data.description).toBe('string');
      const description = String(data.description).trim();
      expect(description.length).toBeGreaterThan(0);
      expect(description.length).toBeLessThanOrEqual(500);
      if (data.whenToUse !== undefined) {
        expect(typeof data.whenToUse).toBe('string');
      }
    }
  });

  it('lists every skill in the main skill index', () => {
    const { body } = readSkill('club-site');
    for (const name of expectedSkills) {
      expect(body).toContain(name);
    }
    expect(body).toContain('.agents/skills/');
    expect(body).toContain('docs/README.md');
  });

  it('points the repository entry file at the main skill and documentation', () => {
    const agents = readFileSync(join(repoRoot, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('docs/README.md');
    expect(agents).toContain('.agents/skills/');
    expect(agents).toContain('club-site');
  });
});
