import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';
import { loadConfig } from '@snoopui/core/config.js';
import { createSnoopMiddleware, normalizeBasePath } from '@snoopui/core/server/http.js';
import { createScanService, emptyManifest, emptyStyleIndex } from '@snoopui/core/server/service.js';
import { resolveIsolation } from '@snoopui/core/server/isolation.js';
import type { IsolationConfig } from '@snoopui/core/schema/config.js';
import { createSnoopWebSocket } from '@snoopui/core/server/ws.js';
import { shouldTagFile, tagSource } from '@snoopui/core/runtime/tagging.js';
import { toPosixPath } from '@snoopui/core/utils/paths.js';
import { collectAliases } from './aliases.js';
import { createCanvasPlugin } from './canvas.js';

const AXE_CORE_URL = '/__snoop/axe-core.js';

/**
 * Read axe-core's minified browser build. The published package ships it as
 * `dist/axe.min.js` (copied at build time) so it is not inlined into
 * `vite.js`; in the source layout it comes from the workspace dependency.
 */
export function loadAxeSource(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [join(here, 'axe.min.js'), resolve(here, '..', 'dist', 'axe.min.js')];
  try {
    candidates.push(createRequire(import.meta.url).resolve('axe-core/axe.min.js'));
  } catch {
    // axe-core is not installed next to the source; the bundled copy is used.
  }
  for (const file of candidates) {
    if (existsSync(file)) return readFileSync(file, 'utf8');
  }
  return null;
}

/**
 * Vite plugin to serve the axe-core module at a known URL.
 * The agent fetches the browser build as text and evaluates it to avoid
 * virtual module resolution issues with dynamic imports. The file is read on
 * the first request, so projects that never run axe never load it.
 */
function createAxeCorePlugin(): Plugin {
  let axeCoreCode: string | null | undefined;

  return {
    name: 'snoop:axe-core',
    apply: 'serve',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === AXE_CORE_URL) {
          if (axeCoreCode === undefined) axeCoreCode = loadAxeSource();
          if (axeCoreCode) {
            res.setHeader('Content-Type', 'application/javascript');
            res.end(axeCoreCode);
          } else {
            res.statusCode = 404;
            res.end('axe-core not available');
          }
          return;
        }
        next();
      });
    },
  };
}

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

/**
 * The dev server can listen on a port chosen by Vite or the CLI. The middleware
 * needs that exact host:port for its DNS rebinding check.
 */
export function resolveServerHost(server: ViteDevServer): string {
  const configured = server.config.server.host;
  const host =
    typeof configured === 'string' && configured !== '0.0.0.0' && configured !== '::'
      ? configured
      : '127.0.0.1';
  const formatted = host.includes(':') ? `[${host}]` : host;
  return `${formatted}:${server.config.server.port ?? 5173}`;
}

export function snoop(options: SnoopPluginOptions = {}): Plugin[] {
  let dispose: (() => void) | undefined;
  let root = process.cwd();
  let service: ReturnType<typeof createScanService> | undefined;

  let isolationConfig: IsolationConfig | undefined;

  const canvasPlugin = createCanvasPlugin(() => {
    const manifest = service?.getSnapshot().manifest ?? emptyManifest();
    return {
      root,
      manifest,
      styles: service?.getStyles() ?? emptyStyleIndex(),
      ...(isolationConfig ? { isolation: resolveIsolation(manifest, isolationConfig) } : {}),
    };
  });
  const axeCorePlugin = createAxeCorePlugin();

  return [
    canvasPlugin,
    axeCorePlugin,
    {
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
        isolationConfig = config.isolation;
        const basePath = normalizeBasePath(options.basePath ?? config.basePath);
        const appUrl = options.appUrl ?? config.appUrl;
        const clientDir = options.clientDir ?? findClientDir();

        const scanService = createScanService({
          cwd,
          include: config.include,
          exclude: config.exclude,
          tokens: config.tokens,
          extractCandidate: config.extractCandidate,
          config,
          ...(options.cache !== undefined ? { cache: options.cache } : {}),
          aliases: collectAliases(server.config.resolve.alias),
          resolveCssModules: (files) => resolveCssModules(server, files),
          onError(error) {
            server.config.logger.error(
              `[snoop] scan failed: ${error instanceof Error ? error.message : String(error)}`,
            );
          },
          onWarning(message) {
            server.config.logger.warn(`[snoop] ${message}`);
          },
        });
        service = scanService;

        const bridge = createSnoopWebSocket({ service: scanService });

        server.middlewares.use(
          createSnoopMiddleware({
            service: scanService,
            clientDir,
            root: cwd,
            canvas: true,
            framework: 'vite',
            basePath,
            appUrl,
            sweep: config.sweep,
            isolation: config.isolation,
            ...(config.editor ? { editor: config.editor } : {}),
            agents: bridge,
            serverHost: resolveServerHost(server),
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
            void scanService.refresh();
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
          scanService.dispose();
        };

        server.httpServer?.once('close', () => {
          dispose?.();
          dispose = undefined;
        });

        warnIfExposed(server);

        // `transformRequest` (used for CSS Modules) needs the plugin container to
        // be fully ready. Defer the first scan until the server is listening.
        if (server.httpServer?.listening) {
          void scanService.refresh();
        } else if (server.httpServer) {
          server.httpServer.once('listening', () => void scanService.refresh());
        } else {
          void scanService.refresh();
        }
      },

      closeBundle() {
        dispose?.();
        dispose = undefined;
      },
    },
  ];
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

/**
 * Ask Vite for each CSS Module's generated class mapping. The dev server's own
 * transform owns the naming scheme, so Snoop never reimplements it.
 */
async function resolveCssModules(
  server: ViteDevServer,
  files: string[],
): Promise<Record<string, Record<string, string>>> {
  const maps: Record<string, Record<string, string>> = {};

  await Promise.all(
    files.map(async (file) => {
      try {
        const result = await server.transformRequest(`/${file}`);
        const map = parseCssModuleExports(result?.code ?? '');

        if (map) {
          maps[file] = map;
        }
      } catch {
        // A module that Vite cannot transform simply keeps its original
        // selectors. The resolver labels those matches INFERRED.
      }
    }),
  );

  return maps;
}

/** Read original -> generated class names from Vite's CSS Modules JS output. */
export function parseCssModuleExports(code: string): Record<string, string> | undefined {
  const named = new Map<string, string>();
  const namedPattern = /export const (\w+) = ("(?:[^"\\]|\\.)*");/g;

  for (const match of code.matchAll(namedPattern)) {
    const name = match[1];
    const value = match[2];
    if (name && value) {
      named.set(name, decodeStringLiteral(value));
    }
  }

  const defaultMatch = /export default\s*(\{[\s\S]*?\});?\s*(?:import\.meta|$)/.exec(code);

  if (!defaultMatch?.[1]) {
    return named.size > 0 ? Object.fromEntries(named) : undefined;
  }

  const body = defaultMatch[1];
  const map: Record<string, string> = {};
  const entryPattern =
    /(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\w+))\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(\w+))/g;

  for (const match of body.matchAll(entryPattern)) {
    const key = match[1] ?? match[2] ?? match[3];
    const quotedValue = match[4] ?? match[5];
    const reference = match[6];

    if (!key) {
      continue;
    }

    const value =
      quotedValue !== undefined ? decodeStringLiteral(quotedValue) : named.get(reference ?? '');
    if (value) {
      map[key] = value;
    }
  }

  return Object.keys(map).length > 0 ? map : named.size > 0 ? Object.fromEntries(named) : undefined;
}

function decodeStringLiteral(value: string): string {
  const unquoted = /^(['"]).*\1$/s.test(value) ? value.slice(1, -1) : value;
  return unquoted.replace(/\\(.)/g, '$1');
}

export default snoop;

function loadAgentModule(): string {
  const file = findAgentFile();

  if (!file) {
    return MISSING_AGENT_MODULE;
  }

  return readFileSync(file, 'utf8');
}

function findAgentFile(): string | undefined {
  // `@snoopui/runtime` is a dependency of this package, so Node's resolver finds
  // its built agent both in a consumer's node_modules and in the workspace.
  try {
    const file = fileURLToPath(import.meta.resolve('@snoopui/runtime'));
    return existsSync(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

function findClientDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    // Bundled: dist/vite.js -> dist/client.
    resolve(here, 'client'),
    // Source layout: packages/adapter-vite/src/vite.ts -> packages/adapter-vite/src/client
    resolve(here, '..', 'client'),
    // Source layout: packages/adapter-vite/src/vite.ts -> packages/adapter-vite/dist/client
    resolve(here, '..', 'dist', 'client'),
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

  if (basename(relativePath).startsWith('tailwind.config.')) {
    return true;
  }

  return /\.(jsx?|tsx?|mjs|cjs|mts|cts|css)$/.test(relativePath);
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
