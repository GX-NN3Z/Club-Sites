import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { generateBuildFontSubsets, generateFontSubsets, injectBuildFonts } from './font-subsets';

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(0)} KB`;
}

let projectRoot = '';
let projectBase = '/';

/**
 * Generate the source-scan font subsets at Astro config setup so dev, `astro
 * check` and the temp builds in tests can import them. In dev, text edits can
 * add new characters, so watch the source tree and refresh the generated files
 * before a full reload. Production builds additionally generate rendered
 * subsets at `astro:build:done` and inject them into every page.
 */
export const fontIntegration: AstroIntegration = {
  name: 'club-site-fonts',
  hooks: {
    'astro:config:setup': async ({ config, command, updateConfig, logger }) => {
      const root = fileURLToPath(config.root);
      const base = config.base;
      projectRoot = root;
      projectBase = base;
      const result = await generateFontSubsets({ root, base });
      if (command === 'dev') {
        logger.info(
          `字体子集：${result.charsetSize} 个字符，${result.files.length} 个文件，${formatKilobytes(result.totalBytes)}${result.changed ? '' : '（复用已有生成结果）'}`,
        );
      } else {
        logger.debug(
          `字体子集（开发/工具链）：${result.charsetSize} 个字符，${result.files.length} 个文件`,
        );
      }

      if (command !== 'dev') return;

      updateConfig({
        vite: {
          plugins: [
            {
              name: 'club-site-dev-fonts',
              apply: 'serve',
              configureServer(server) {
                let timer: ReturnType<typeof setTimeout> | undefined;
                let running = false;
                let pending = false;

                const refresh = async () => {
                  if (running) {
                    pending = true;
                    return;
                  }
                  running = true;
                  try {
                    const next = await generateFontSubsets({ root, base });
                    if (next.changed) {
                      server.config.logger.info(
                        `字体子集已更新：${next.charsetSize} 个字符，${formatKilobytes(next.totalBytes)}`,
                      );
                      server.ws.send({ type: 'full-reload' });
                    }
                  } catch (error) {
                    server.config.logger.error(
                      `生成字体子集失败：${error instanceof Error ? error.message : String(error)}`,
                    );
                  } finally {
                    running = false;
                    if (pending) {
                      pending = false;
                      schedule();
                    }
                  }
                };

                const schedule = () => {
                  if (timer) clearTimeout(timer);
                  timer = setTimeout(() => {
                    timer = undefined;
                    void refresh();
                  }, 200);
                };

                const onFileEvent = (file: string) => {
                  const relative = path.relative(root, file).split(path.sep).join('/');
                  if (!relative.startsWith('src/')) return;
                  if (relative.startsWith('src/generated/')) return;
                  schedule();
                };

                server.watcher.on('add', onFileEvent);
                server.watcher.on('change', onFileEvent);
                server.watcher.on('unlink', onFileEvent);
                server.httpServer?.once('close', () => {
                  if (timer) clearTimeout(timer);
                });
              },
            },
          ],
        },
      });
    },
    'astro:build:done': async ({ dir, logger }) => {
      const distRoot = fileURLToPath(dir);
      const result = await generateBuildFontSubsets({
        root: projectRoot,
        base: projectBase,
        distRoot,
      });
      const pages = await injectBuildFonts({
        distRoot,
        css: result.css,
        preloads: result.preloads,
      });
      logger.info(
        `构建字体子集：${result.charsetSize} 个字符，${result.files.length} 个文件，${formatKilobytes(result.totalBytes)}，注入 ${pages} 个页面`,
      );
    },
  },
};
