import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';
import { loadConfig } from '../config.js';
import { createSnoopMiddleware, normalizeBasePath } from '../server/http.js';
import { createScanService } from '../server/service.js';
import { createSnoopWebSocket } from '../server/ws.js';
import { shouldTagFile, tagSource } from '../runtime/tagging.js';
import { toPosixPath } from '../utils/paths.js';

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
   * Inject the runtime agent into the app. Enabled by default.
   */
  runtime?: boolean;
  /**
   * Override the built dashboard directory. Used by tests and unusual installs.
   * @internal
   */
  clientDir?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const VIRTUAL_AGENT_ID = 'virtual:snoop-agent';
const RESOLVED_AGENT_ID = `\0${VIRTUAL_AGENT_ID}`;
const MISSING_AGENT_MODULE = `console.warn('[snoop] The runtime agent bundle is missing. Run \`pnpm build\` in the Snoop package.');`;

export function snoop(options: SnoopPluginOptions = {}): Plugin {
  let dispose: (() => void) | undefined;
  let root = process.cwd();

  return {
    name: 'snoop-ui',
    apply: 'serve',
    // The tagging transform has to see the original JSX, before the React
    // plugin compiles it away.
    enforce: 'pre',

    configResolved(config) {
      root = config.root;
    },

    resolveId(id) {
      if (id === VIRTUAL_AGENT_ID || id === RESOLVED_AGENT_ID) {
        return RESOLVED_AGENT_ID;
      }

      return undefined;
    },

    load(id) {
      if (id === RESOLVED_AGENT_ID) {
        return loadAgentModule();
      }

      return undefined;
    },

    transform: {
      order: 'pre',
      handler(code, id) {
        return transformSource(code, id, root);
      },
    },

    // The agent script has to be injected before Vite's own HTML transform
    // runs. Only then does Vite rewrite the inline module into a proxied
    // module request, which is what makes `virtual:snoop-agent` resolve.
    transformIndexHtml: {
      order: 'pre',
      handler() {
        if (options.runtime === false) {
          return [];
        }

        return [
          {
            tag: 'script',
            attrs: { type: 'module' },
            children: `import '${VIRTUAL_AGENT_ID}';`,
            injectTo: 'body' as const,
          },
        ];
      },
    },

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

      const bridge = createSnoopWebSocket({ service });

      server.middlewares.use(
        createSnoopMiddleware({
          service,
          clientDir,
          basePath,
          appUrl,
          ...(config.editor ? { editor: config.editor } : {}),
          agents: bridge,
        }),
      );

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

function transformSource(code: string, id: string, root: string) {
  const [filePath] = id.split('?');

  if (!filePath || !filePath.startsWith('/') || filePath.includes('/node_modules/')) {
    return undefined;
  }

  if (!shouldTagFile(filePath)) {
    return undefined;
  }

  const relativePath = relative(root, filePath);
  if (!relativePath || relativePath.startsWith('..')) {
    return undefined;
  }

  const file = toPosixPath(relativePath);
  const result = tagSource(code, { file, extension: extname(filePath) });

  if (result.tags.length === 0) {
    return undefined;
  }

  return { code: result.code, map: null };
}

function loadAgentModule(): string {
  const file = findAgentFile();

  if (!file) {
    return MISSING_AGENT_MODULE;
  }

  return readFileSync(file, 'utf8');
}

function findAgentFile(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    // Bundled: dist/vite.js -> dist/runtime/agent.js.
    resolve(here, 'runtime', 'agent.js'),
    // Source layout: src/plugin/vite.ts -> src/runtime/agent.js.
    resolve(here, '..', 'runtime', 'agent.js'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return undefined;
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
