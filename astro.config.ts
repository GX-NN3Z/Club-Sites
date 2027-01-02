import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { ensureContentModulesFresh } from './src/lib/content-modules-guard';
import { fontIntegration } from './src/lib/font-integration';
import { generateRegistry } from './src/lib/registry-generator';
import { resolveSiteUrl } from './src/lib/site-url';

const registryIntegration: AstroIntegration = {
  name: 'club-site-registry',
  hooks: {
    'astro:config:setup': async ({ config }) => {
      const root = fileURLToPath(config.root);
      await ensureContentModulesFresh(root);
      await generateRegistry(root);
    },
  },
};

export default defineConfig({
  site: resolveSiteUrl(),
  integrations: [mdx(), registryIntegration, fontIntegration],
});
