import { existsSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';
import { loadConfig } from '../config.js';
import { createSnoopMiddleware, normalizeBasePath } from '../server/http.js';
import { createScanService } from '../server/service.js';
import { createSnoopWebSocket } from '../server/ws.js';

export interface SnoopPluginOptions {
  /**
   * Where the dashboard is served. Defaults to the config value (`/ui`).
   */
  basePath?: string;
  /**
   * The app URL loaded inside the dashboard preview iframe. Defaults to `/`.
   */
  appUrl?: string;
  /** Override content-hash caching. Enabled by default. */
  cache?: boolean;
  /**
   * Override the built dashboard directory. Used by tests and unusual installs.
   * @internal
   */
  clientDir?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function snoop(options: SnoopPluginOptions = {}): Plugin {
  let dispose: (() => void) | undefined;

  return {
    name: 'snoop-ui',
    apply: 'serve',

    async configureServer(server) {
      const cwd = server.config.root;
      const config = await loadConfig({ cwd });
      const basePath = normalizeBasePath(options.basePath ?? config.basePath);
      const appUrl = options.appUrl ?? config.appUrl;
      const clientDir = options.clientDir ?? findClientDir();

      const service = createScanService({
        cwd,
        include: config.include,
        exclude: config.exclude,
        ...(options.cache !== undefined ? { cache: options.cache } : {}),
        onError(error) {
          server.config.logger.error(
            `[snoop] scan failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        },
      });

      server.middlewares.use(
        createSnoopMiddleware({
          service,
          clientDir,
          basePath,
          appUrl,
        }),
      );

      const bridge = createSnoopWebSocket({ service });
      const onUpgrade = (
        req: Parameters<typeof bridge.handleUpgrade>[0],
        socket: Parameters<typeof bridge.handleUpgrade>[1],
        head: Buffer,
      ) => {
        bridge.handleUpgrade(req, socket, head);
      };

      server.httpServer?.on('upgrade', onUpgrade);

      let timer: ReturnType<typeof setTimeout> | undefined;
      const scheduleRefresh = () => {
        if (timer) {
          clearTimeout(timer);
        }

        timer = setTimeout(() => {
          timer = undefined;
          void service.refresh();
        }, 120);
      };

      const onFileChange = (_event: string, file: string) => {
        if (shouldRefresh(file, cwd)) {
          scheduleRefresh();
        }
      };

      server.watcher.on('all', onFileChange);

      dispose = () => {
        if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }

        server.watcher.off('all', onFileChange);
        server.httpServer?.off('upgrade', onUpgrade);
        bridge.close();
        service.dispose();
      };

      server.httpServer?.once('close', () => {
        dispose?.();
        dispose = undefined;
      });

      warnIfExposed(server);
      void service.refresh();
    },

    closeBundle() {
      dispose?.();
      dispose = undefined;
    },
  };
}

function findClientDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    // Bundled: dist/vite.js -> dist/client.
    resolve(here, 'client'),
    // Source: src/plugin/vite.ts -> src/client.
    resolve(here, '..', 'client'),
  ];

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return candidates[0] ?? resolve(here, 'client');
}

function shouldRefresh(file: string, cwd: string): boolean {
  const relativePath = relative(cwd, file).split(sep).join('/');

  if (!relativePath || relativePath.startsWith('../')) {
    return false;
  }

  if (/(^|\/)(node_modules|dist|build|coverage|\.git|\.snoop)(\/|$)/.test(relativePath)) {
    return false;
  }

  if (basename(relativePath).startsWith('snoop.config.')) {
    return true;
  }

  return /\.(jsx?|tsx?|mjs|cjs|mts|cts)$/.test(relativePath);
}

function warnIfExposed(server: ViteDevServer): void {
  const host = server.config.server.host;
  const exposed =
    host === true || (typeof host === 'string' && host.length > 0 && !LOCAL_HOSTS.has(host));

  if (exposed) {
    server.config.logger.warn(
      '[snoop] The Vite dev server is exposed beyond localhost. The dashboard is read-only, but keep it on a trusted network.',
    );
  }
}

export default snoop;
