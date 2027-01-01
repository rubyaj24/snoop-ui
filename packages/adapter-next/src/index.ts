/**
 * Snoop Next.js adapter options.
 */
export interface SnoopNextOptions {
  /**
   * Where the dashboard is served. Defaults to `/ui`.
   */
  basePath?: string;
  /**
   * The app URL loaded inside the dashboard preview iframe. Defaults to the
   * Next.js dev server origin (http://localhost:3000 or PORT).
   */
  appUrl?: string;
  /**
   * Override content-hash caching. Enabled by default.
   */
  cache?: boolean;
  /**
   * Inject the runtime agent into the app. Enabled by default.
   */
  runtime?: boolean;
  /**
   * Port for the Snoop server (dashboard + WebSocket), bound to 127.0.0.1.
   * Defaults to 4123 (or the `SNOOP_PORT` environment variable). Snoop fails
   * loudly if the port is taken and never falls back to another port.
   */
  port?: number;
  /**
   * Extra exact origins of the host app allowed to reach the Snoop server.
   * `http://localhost:3000` and `http://127.0.0.1:3000` (or `PORT`) are always allowed.
   */
  allowedOrigins?: string[];
}

/**
 * Extended NextConfig with Snoop options.
 */
export interface SnoopNextConfig {
  snoop?: SnoopNextOptions;
}

interface NextConfigHooks {
  webpack?: (config: unknown, options: unknown) => unknown;
  turbopack?: Record<string, unknown>;
  experimental?: Record<string, unknown> & { turbo?: Record<string, unknown> };
  rewrites?: () => Promise<Array<{ source: string; destination: string }>>;
}

interface SnoopInternalOptions {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port?: number;
  allowedOrigins?: string[];
}

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SNOOP_HOST } from './agent-url.js';
import {
  CANVAS_IMPORT,
  devPageExtensions,
  ensureCanvasFiles,
  findCanvasRoute,
  writeComponentMap,
} from './canvas.js';
import { portInUseMessage, resolveAppOrigins, resolveSnoopPort } from './port.js';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { existsSync } from 'node:fs';
import type {
  IncomingMessage as _IncomingMessage,
  ServerResponse as _ServerResponse,
} from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOADER_PATH = resolve(__dirname, 'loader.cjs');
// Turbopack bundles Babel (through react-docgen) when it cannot externalize
// the Snoop packages, e.g. pnpm workspace links. Babel has a literal
// `require('@babel/preset-typescript/package.json')` on its `.cts` config
// error path; when that optional package is not installed, Turbopack fails
// the whole build. Alias it to a module that throws MODULE_NOT_FOUND, which is
// what Node would do at runtime.
const MISSING_MODULE_PATH = resolve(__dirname, 'missing-module.cjs');
// Production builds alias the Snoop entry points to this no-op module, the
// Turbopack counterpart of the webpack `PRODUCTION_STUB` below. Next 16 builds
// with Turbopack by default.
const PRODUCTION_STUB_PATH = resolve(__dirname, 'production-stub.js');

// Find the dashboard client directory, built by `@snoopui/adapter-vite`.
function findClientDir(): string {
  const candidates: string[] = [];

  // Installed layout: resolve the adapter-vite entry and read its sibling
  // `client` directory. This follows pnpm's isolated store correctly.
  try {
    const require = createRequire(import.meta.url);
    const viteEntry = require.resolve('@snoopui/adapter-vite');
    candidates.push(resolve(dirname(viteEntry), 'client'));
  } catch {
    // adapter-vite is not resolvable; fall through to the layout guesses.
  }

  candidates.push(
    // Bundled: dist/index.js -> dist/client
    resolve(__dirname, 'client'),
    // Workspace layout: packages/adapter-next/{src,dist} -> packages/adapter-vite/dist/client
    resolve(__dirname, '..', '..', 'adapter-vite', 'dist', 'client'),
  );

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return candidates[0] ?? resolve(__dirname, 'client');
}

/**
 * axe-core's browser build, for the `a11y/axe` rule. `@snoopui/adapter-vite`
 * ships it as `dist/axe.min.js` next to its entry; in the workspace it can also
 * come from the axe-core package. Without it, `a11y/axe` stays quiet.
 */
function findAxeFile(): string | undefined {
  const require = createRequire(import.meta.url);
  const candidates: string[] = [];
  try {
    candidates.push(resolve(dirname(require.resolve('@snoopui/adapter-vite')), 'axe.min.js'));
  } catch {
    // adapter-vite is not resolvable; try the package and the workspace layout.
  }
  try {
    candidates.push(require.resolve('axe-core/axe.min.js'));
  } catch {
    // axe-core is not installed next to the adapter.
  }
  candidates.push(resolve(__dirname, '..', '..', 'adapter-vite', 'dist', 'axe.min.js'));
  return candidates.find((candidate) => existsSync(candidate));
}

export { resolveSnoopPort } from './port.js';

interface RunningServer {
  port: number;
  close(): Promise<void>;
}

// Next evaluates the config, webpack hook, and instrumentation in separate
// module graphs, so the single-start guard lives on globalThis.
const SERVER_KEY = Symbol.for('snoopui.adapter-next.server');
type GlobalWithServer = typeof globalThis & { [SERVER_KEY]?: Promise<RunningServer> };

// `withSnoop()` runs while Next loads the config; `register()` runs later from
// the instrumentation hook in another module graph. Passing the resolved
// options through globalThis keeps the two in sync.
const OPTIONS_KEY = Symbol.for('snoopui.adapter-next.options');
type ResolvedOptions = {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port: number;
  allowedOrigins?: string[];
};
type GlobalWithOptions = typeof globalThis & { [OPTIONS_KEY]?: ResolvedOptions };

/** Options resolved by `withSnoop()`, with defaults for a bare `register()`. */
export function getSnoopOptions(): ResolvedOptions {
  return (
    (globalThis as GlobalWithOptions)[OPTIONS_KEY] ?? {
      basePath: '/ui',
      appUrl: '/',
      cache: true,
      runtime: true,
      port: resolveSnoopPort(),
    }
  );
}

/**
 * Create the Snoop Next.js plugin.
 * This wraps Next.js config to add Snoop functionality:
 * - Source tagging via Webpack/Turbopack loaders
 * - Dashboard and WebSocket server (dev only)
 * - Agent injection via instrumentation (dev only)
 */
export function withSnoop(
  nextConfig: Record<string, unknown> = {},
  options: Record<string, unknown> = {},
): Record<string, unknown> {
  const opts = options as unknown as SnoopInternalOptions;
  const { basePath = '/ui', appUrl, cache = true, runtime = true, allowedOrigins } = opts;
  const port = resolveSnoopPort(opts.port);

  // Default appUrl to the Next.js dev server origin.
  // Next.js uses PORT (or 3000) on localhost/127.0.0.1.
  const appPort = process.env.PORT && /^\d+$/.test(process.env.PORT) ? process.env.PORT : '3000';
  // A Next.js `basePath` moves the app, so the preview iframe must include it.
  const nextBasePath =
    typeof nextConfig.basePath === 'string' ? nextConfig.basePath.replace(/\/+$/, '') : '';
  const resolvedAppUrl = appUrl ?? `http://localhost:${appPort}${nextBasePath}`;

  // Only apply during development
  const isDev = process.env.NODE_ENV !== 'production';

  (globalThis as GlobalWithOptions)[OPTIONS_KEY] = {
    basePath,
    appUrl: resolvedAppUrl,
    cache,
    runtime,
    port,
    ...(allowedOrigins ? { allowedOrigins } : {}),
  };

  const typedNextConfig = nextConfig as NextConfigHooks;
  // Next 15.0–15.2 read Turbopack settings from `experimental.turbo`; 15.3
  // added the top-level `turbopack` key, and 16 removed the old one.
  const legacyTurbo = usesExperimentalTurbo(process.cwd());
  const existingTurbo =
    (legacyTurbo ? typedNextConfig.experimental?.turbo : typedNextConfig.turbopack) ?? {};
  const setTurbo = (value: Record<string, unknown>) => {
    if (legacyTurbo) {
      result.experimental = { ...typedNextConfig.experimental, turbo: value };
    } else {
      result.turbopack = value;
    }
  };

  const result: Record<string, unknown> = {
    ...nextConfig,
  };

  // The canvas route exists only after `snoop init` added it; then its
  // generated module must exist before Next resolves the alias.
  const canvas =
    isDev && findCanvasRoute(process.cwd()) ? ensureCanvasFiles(process.cwd()) : undefined;

  if (isDev) {
    // Webpack configuration
    result.webpack = (config: Record<string, unknown>, opts: Record<string, unknown>) => {
      // Tag both compilations in dev: Server Components render DOM too, so the
      // server bundle needs the same `data-snoop-src` attributes as the client.
      if (opts.dev) {
        // Add Snoop tagging loader for JSX/TSX files
        config.module = config.module || {};
        const moduleConfig = config.module as { rules?: unknown[] };
        moduleConfig.rules = moduleConfig.rules || [];

        // Add Snoop tagging loader before other loaders. `enforce: 'pre'` is
        // what actually makes it run before Next's SWC loader.
        moduleConfig.rules.unshift({
          test: /\.(jsx|tsx)$/,
          enforce: 'pre',
          exclude: /node_modules/,
          use: [
            {
              loader: LOADER_PATH,
              options: {
                rootDir: process.cwd(),
              },
            },
          ],
        });
      }

      addSnoopExternals(config, opts, 'require');

      if (canvas) {
        const resolveConfig = (config.resolve ?? {}) as { alias?: Record<string, unknown> };
        config.resolve = resolveConfig;
        resolveConfig.alias = { ...resolveConfig.alias, [`${CANVAS_IMPORT}$`]: canvas.module };
      }

      // The app's own hook gets Next's options (dev, isServer, ...), not Snoop's.
      return typeof typedNextConfig.webpack === 'function'
        ? typedNextConfig.webpack(config, opts)
        : config;
    };

    // Dev-only isolated canvas, when `snoop init` added its route file.
    if (canvas) {
      result.pageExtensions = devPageExtensions(nextConfig.pageExtensions);
    }

    // Keep the Snoop server (react-docgen, Babel) out of the server bundle for
    // both bundlers in dev. Turbopack ignores the webpack externals above, and
    // bundling Babel fails on its dynamic requires.
    const existingExternalPackages = Array.isArray(nextConfig.serverExternalPackages)
      ? (nextConfig.serverExternalPackages as string[])
      : [];
    result.serverExternalPackages = [
      ...new Set([...existingExternalPackages, ...SNOOP_SERVER_PACKAGES]),
    ];

    // Turbopack configuration: tag JSX in dev under `next dev --turbo`.
    // Turbopack rules are ignored by webpack and production builds.
    // See: https://nextjs.org/docs/app/api-reference/next-config-js/turbopack
    setTurbo({
      ...existingTurbo,
      resolveAlias: {
        // Turbopack resolves alias targets relative to the project directory.
        '@babel/preset-typescript/package.json': projectRelative(MISSING_MODULE_PATH),
        ...(canvas ? { [CANVAS_IMPORT]: projectRelative(canvas.module) } : {}),
        ...(existingTurbo.resolveAlias as Record<string, unknown> | undefined),
      },
      rules: {
        ...(existingTurbo.rules as Record<string, unknown> | undefined),
        '*.tsx': {
          loaders: [{ loader: LOADER_PATH, options: { rootDir: process.cwd() } }],
        },
        '*.jsx': {
          loaders: [{ loader: LOADER_PATH, options: { rootDir: process.cwd() } }],
        },
      },
    });

    // Proxy the dashboard and API through the app origin (dev only), so the
    // dashboard, the preview iframe and the agent share one origin.
    const target = `http://${SNOOP_HOST}:${port}`;
    result.rewrites = async () =>
      mergeSnoopRewrites(
        await (typedNextConfig.rewrites ? typedNextConfig.rewrites() : []),
        basePath,
        target,
      );
    // Long-lived WebSocket and slow scans must not hit the dev proxy timeout.
    const experimental = (result.experimental ?? typedNextConfig.experimental ?? {}) as Record<
      string,
      unknown
    >;
    result.experimental = { proxyTimeout: PROXY_TIMEOUT_MS, ...experimental };
  } else {
    // Production: no tagging, rewrites or Turbopack rules. Only keep the Snoop
    // packages out of the server bundle so `next build` does not try to bundle
    // the dev server behind the instrumentation hook's NODE_ENV guard, with
    // either bundler. Next 16 refuses a Turbopack build that has a webpack
    // config and no turbopack config, so both are always set.
    // Next before 15.3 has no Turbopack production build, so only newer
    // versions need the aliases.
    const stub = projectRelative(PRODUCTION_STUB_PATH);
    if (!legacyTurbo) {
      setTurbo({
        ...existingTurbo,
        resolveAlias: {
          ...(existingTurbo.resolveAlias as Record<string, unknown> | undefined),
          'snoop-ui/next': stub,
          '@snoopui/adapter-next': stub,
          '@snoopui/adapter-next/register': stub,
        },
      });
    }
    result.webpack = (config: Record<string, unknown>, opts: Record<string, unknown>) => {
      addSnoopExternals(config, opts, 'stub');
      return typeof typedNextConfig.webpack === 'function'
        ? typedNextConfig.webpack(config, opts)
        : config;
    };
  }

  return result;
}

/** Dev proxy timeout for Snoop requests (ten minutes). */
const PROXY_TIMEOUT_MS = 600_000;

type RewriteRule = {
  source: string;
  destination: string;
  has?: unknown[];
  basePath?: false;
};
type RewriteGroups = {
  beforeFiles?: RewriteRule[];
  afterFiles?: RewriteRule[];
  fallback?: RewriteRule[];
};

/**
 * Adds the Snoop proxy rewrites to the app's own rewrites, whether they are an
 * array (treated as afterFiles) or a `{ beforeFiles, afterFiles, fallback }`
 * object. Only requests whose Host is localhost or 127.0.0.1 are proxied.
 */
export function mergeSnoopRewrites(
  user: RewriteRule[] | RewriteGroups,
  basePath: string,
  target: string,
): RewriteRule[] | RewriteGroups {
  const has = [{ type: 'host', value: '(localhost|127\\.0\\.0\\.1)' }];
  // `basePath: false` keeps Next from prefixing these sources with the app's own
  // `basePath`, so the dashboard and `/__snoop` stay at the origin root, where
  // the dashboard client and the agent script expect them.
  const mine: RewriteRule[] = [
    { source: basePath, destination: `${target}${basePath}`, basePath: false, has },
    {
      source: `${basePath}/:path*`,
      destination: `${target}${basePath}/:path*`,
      basePath: false,
      has,
    },
    {
      source: '/__snoop/:path*',
      destination: `${target}/__snoop/:path*`,
      basePath: false,
      has,
    },
  ];
  if (Array.isArray(user)) return { beforeFiles: [], afterFiles: [...user, ...mine], fallback: [] };
  return { ...user, afterFiles: [...(user.afterFiles ?? []), ...mine] };
}

/**
 * The instrumentation hook imports the Snoop server, which pulls in
 * react-docgen and Babel. Keep those Node-only packages out of the Node server
 * bundle in dev and production: `next build` still resolves the dynamic import
 * behind the NODE_ENV guard, and Babel's dynamic requires (for example
 * `@babel/preset-typescript`) fail to resolve when bundled. Matching by request
 * also covers pnpm workspace symlinks whose realpath is outside node_modules.
 *
 * In dev the packages are loaded with `require`. In production they are
 * replaced by an inline no-op module: nothing is required, so Next's output
 * file tracing does not copy Snoop, react-docgen and Babel into the deployment,
 * and an instrumentation hook without the NODE_ENV guard still does nothing.
 */
/** Packages that make up the Snoop dev server; never bundled into the Next server. */
const SNOOP_SERVER_PACKAGES = [
  'snoop-ui',
  '@snoopui/adapter-next',
  '@snoopui/core',
  '@snoopui/runtime',
] as const;

const PRODUCTION_STUB =
  'var { register: function () {}, withSnoop: function (config) { return config; } }';

/**
 * True when the app's Next.js is older than 15.3 and reads Turbopack settings
 * from `experimental.turbo`. When Next cannot be resolved, the current
 * top-level `turbopack` key is used.
 */
export function usesExperimentalTurbo(cwd: string): boolean {
  try {
    const require = createRequire(join(cwd, 'package.json'));
    const { version } = require('next/package.json') as { version?: string };
    const [major = 0, minor = 0] = String(version).split('.').map(Number);
    return major < 15 || (major === 15 && minor < 3);
  } catch {
    return false;
  }
}

function projectRelative(path: string): string {
  const relativePath = relative(process.cwd(), path).split(sep).join('/');
  // `./` or `../` marks a relative path; `.snoop/...` alone would be read as a package name.
  return relativePath.startsWith('./') || relativePath.startsWith('../')
    ? relativePath
    : `./${relativePath}`;
}

function addSnoopExternals(
  config: Record<string, unknown>,
  opts: Record<string, unknown>,
  mode: 'require' | 'stub',
): void {
  if (!opts.isServer || opts.nextRuntime === 'edge') return;

  const externalizeSnoop = (
    { request }: { request?: string },
    callback: (error?: Error | null, result?: string) => void,
  ) => {
    if (request && (request === 'snoop-ui/next' || request.startsWith('@snoopui/'))) {
      callback(undefined, mode === 'require' ? `commonjs ${request}` : PRODUCTION_STUB);
      return;
    }
    callback();
  };

  const existingExternals = config.externals;
  config.externals = [
    ...(Array.isArray(existingExternals)
      ? existingExternals
      : existingExternals
        ? [existingExternals]
        : []),
    externalizeSnoop,
  ];
}

export async function startSnoopServer(opts: {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port?: number;
  allowedOrigins?: string[];
  /** Project directory. Defaults to `process.cwd()`. */
  cwd?: string;
}): Promise<number> {
  const shared = globalThis as GlobalWithServer;
  shared[SERVER_KEY] ??= launchSnoopServer(opts);
  return (await shared[SERVER_KEY]).port;
}

/** Stops the server started by `startSnoopServer`. Mainly for tests. */
export async function stopSnoopServer(): Promise<void> {
  const shared = globalThis as GlobalWithServer;
  const running = shared[SERVER_KEY];
  delete shared[SERVER_KEY];
  if (running) {
    await (await running.catch(() => undefined))?.close();
  }
}

const DEFAULT_INCLUDE = ['**/*.{jsx,tsx}'];
const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/coverage/**',
  '**/.snoop/**',
  '**/*.test.{js,jsx,ts,tsx}',
  '**/*.spec.{js,jsx,ts,tsx}',
  '**/*.stories.{js,jsx,ts,tsx}',
  '**/*.story.{js,jsx,ts,tsx}',
];

/** Loads snoop.config.ts. A bad config warns once and falls back to defaults. */
async function loadSnoopConfig(cwd: string) {
  const { loadConfig } = await import('@snoopui/core/config.js');
  const defaults = { include: DEFAULT_INCLUDE, exclude: DEFAULT_EXCLUDE };
  try {
    return await loadConfig({ cwd, defaults });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(
      `[snoop] Could not read snoop.config.ts, using defaults instead. ${reason.split('\n')[0]}`,
    );
    return await loadConfig({ cwd, defaults, skipFile: true });
  }
}

async function launchSnoopServer(opts: {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port?: number;
  allowedOrigins?: string[];
  /** Project directory. Defaults to `process.cwd()`. */
  cwd?: string;
}): Promise<RunningServer> {
  const port = resolveSnoopPort(opts.port);
  const allowedOrigins = resolveAppOrigins(opts.allowedOrigins);
  const { createScanService } = await import('@snoopui/core/server/service.js');
  const { resolveIsolation } = await import('@snoopui/core/server/isolation.js');
  const { createSnoopMiddleware } = await import('@snoopui/core/server/http.js');
  const { createSnoopWebSocket } = await import('@snoopui/core/server/ws.js');
  const { createServer } = await import('node:http');

  const clientDir = findClientDir();
  const agentFile = resolve(__dirname, 'agent', 'agent.js');
  const axeFile = findAxeFile();

  const cwd = opts.cwd ?? process.cwd();
  const config = await loadSnoopConfig(cwd);

  const scanService = createScanService({
    cwd,
    include: config.include,
    exclude: config.exclude,
    tokens: config.tokens,
    extractCandidate: config.extractCandidate,
    config,
    cache: opts.cache,
    onWarning: (message) => console.warn(`[snoop] ${message}`),
  });

  const wsServer = createSnoopWebSocket({ service: scanService, allowedOrigins });

  // Dev-only canvas: keep the generated component map in step with each scan.
  const canvasRoute = findCanvasRoute(cwd);
  const stopCanvasMap = canvasRoute
    ? scanService.subscribe((snapshot) => {
        if (snapshot.status !== 'ready') return;
        try {
          writeComponentMap(
            cwd,
            snapshot.manifest.nodes,
            resolveIsolation(snapshot.manifest, config.isolation),
          );
        } catch (error) {
          console.warn(
            `[snoop] Could not update the canvas component map: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      })
    : undefined;
  const canvasUrl = canvasRoute ? `${opts.appUrl.replace(/\/+$/, '')}/snoop-canvas` : undefined;

  const middleware = createSnoopMiddleware({
    service: scanService,
    clientDir,
    root: cwd,
    canvas: false,
    ...(canvasUrl ? { canvasUrl } : {}),
    framework: 'next',
    basePath: opts.basePath,
    appUrl: opts.appUrl,
    sweep: config.sweep,
    isolation: config.isolation,
    ...(config.editor ? { editor: config.editor } : {}),
    agents: wsServer,
    agentFile,
    ...(axeFile ? { axeFile } : {}),
    allowedOrigins,
    serverHost: `${SNOOP_HOST}:${port}`,
    forwardedHosts: allowedOrigins.map((origin) => new URL(origin).host),
  });

  // Wrap Connect middleware for Node.js HTTP server
  const requestListener = (req: _IncomingMessage, res: _ServerResponse) => {
    middleware(req, res, () => {
      res.statusCode = 404;
      res.end('Not found');
    });
  };

  const httpServer = createServer(requestListener);
  httpServer.on('upgrade', (req, socket, head) => {
    wsServer.handleUpgrade(req, socket, head);
  });

  const close = (): Promise<void> =>
    new Promise((done) => {
      stopCanvasMap?.();
      wsServer.close();
      scanService.dispose();
      httpServer.close(() => done());
      httpServer.closeAllConnections();
    });

  try {
    await new Promise<void>((resolveListen, rejectListen) => {
      httpServer.once('error', rejectListen);
      httpServer.listen(port, SNOOP_HOST, () => {
        httpServer.off('error', rejectListen);
        resolveListen();
      });
    });
  } catch (error) {
    wsServer.close();
    scanService.dispose();
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new Error(portInUseMessage(port), { cause: error });
    }
    throw error;
  }

  console.log(`[snoop] Snoop UI: http://${SNOOP_HOST}:${port}/ui`);

  // Start initial scan
  await scanService.refresh();

  return { port, close };
}

/**
 * Create the Snoop Next.js plugin (legacy export for compatibility).
 */
export function createNextPlugin(
  nextConfig: Record<string, unknown> = {},
  options: Record<string, unknown> = {},
): Record<string, unknown> {
  return withSnoop(nextConfig, options);
}

export { register } from './register.js';

export default withSnoop;
