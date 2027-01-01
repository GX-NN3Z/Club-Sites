import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Demo clubs are test fixtures, not site content: the production `src/clubs/`
 * directory stays absent so a real site build only renders `/`, `/about` and
 * the 404 page. Tests that need club coverage overlay this tree onto the
 * throwaway build root at `src/clubs/`.
 */
export const clubFixturesRoot = join(repoRoot, 'tests/fixtures/site/clubs');

export async function installClubFixtures(root: string): Promise<void> {
  await cp(clubFixturesRoot, join(root, 'src/clubs'), { recursive: true });
}
