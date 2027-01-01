import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { generateRegistry } from './src/lib/registry-generator';
import { resolveSiteUrl } from './src/lib/site-url';

const registryIntegration: AstroIntegration = {
  name: 'club-site-registry',
  hooks: {
    'astro:config:setup': async ({ config }) => {
      await generateRegistry(fileURLToPath(config.root));
    },
  },
};

export default defineConfig({
  site: resolveSiteUrl(),
  integrations: [mdx(), registryIntegration],
});
