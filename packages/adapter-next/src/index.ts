/**
 * Snoop Next.js adapter options.
 */
export interface SnoopNextOptions {
  /**
   * Where the dashboard is served. Defaults to `/ui`.
   */
  basePath?: string;
  /**
   * The app URL loaded inside the dashboard preview iframe. Defaults to `/`.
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
   * Port for the Snoop server (dashboard + WebSocket). Defaults to 0 (auto).
   */
  port?: number;
  /**
   * Next.js config phase. Used internally.
   * @internal
   */
  _phase?: string;
}

/**
 * Extended NextConfig with Snoop options.
 */
export interface SnoopNextConfig {
  snoop?: SnoopNextOptions;
}

interface NextConfigWithRewrites {
  rewrites?: () => Promise<Array<{ source: string; destination: string }>>;
  webpack?: (config: unknown, options: unknown) => unknown;
  turbopack?: Record<string, unknown>;
}

interface SnoopInternalOptions {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port: number;
  _phase?: string;
}

import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { existsSync } from 'node:fs';
import type {
  IncomingMessage as _IncomingMessage,
  ServerResponse as _ServerResponse,
} from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LOADER_PATH = resolve(__dirname, 'loader.js');

// Find the dashboard client directory (built by adapter-vite)
function findClientDir(): string {
  const here = __dirname;
  const candidates = [
    // Bundled: dist/index.js -> dist/client (if bundled with adapter-vite client)
    resolve(here, 'client'),
    // Source layout: packages/adapter-next/src/index.ts -> packages/adapter-vite/dist/client
    resolve(here, '..', 'adapter-vite', 'dist', 'client'),
    // Source layout: packages/adapter-next/dist -> packages/adapter-vite/dist/client
    resolve(here, '..', 'adapter-vite', 'dist', 'client'),
  ];

  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return candidates[0] ?? resolve(here, 'client');
}

let snoopServerStarted = false;
let _snoopServerPort = 0;

/**
 * Create the Snoop Next.js plugin.
 * This wraps Next.js config to add Snoop functionality:
 * - Source tagging via Webpack/Turbopack loaders
 * - Dashboard and WebSocket server with rewrites
 * - Agent injection via instrumentation
 */
export function withSnoop(
  nextConfig: Record<string, unknown> = {},
  options: Record<string, unknown> = {},
): Record<string, unknown> {
  const opts = options as unknown as SnoopInternalOptions;
  const { basePath = '/ui', appUrl = '/', cache = true, runtime = true, port = 0, _phase } = opts;

  // Only apply during development
  const _isDev = process.env.NODE_ENV !== 'production';

  const typedNextConfig = nextConfig as NextConfigWithRewrites;

  return {
    ...nextConfig,
    // Add rewrites for Snoop dashboard and API (optional - agent connects directly)
    async rewrites() {
      const baseRewrites = await (typedNextConfig.rewrites ? typedNextConfig.rewrites() : []);
      return [
        ...baseRewrites,
        {
          source: '/ui/:path*',
          destination: `/ui/:path*`,
        },
        {
          source: '/__snoop/:path*',
          destination: `/__snoop/:path*`,
        },
      ];
    },

    // Webpack configuration
    webpack(config: Record<string, unknown>, opts: Record<string, unknown>) {
      // Start Snoop server once during dev
      if (opts.dev && !snoopServerStarted) {
        snoopServerStarted = true;
        startSnoopServer({
          basePath,
          appUrl,
          cache,
          runtime,
          port,
        }).then((p) => {
          _snoopServerPort = p;
          console.log(`[snoop] Server started on port ${p}`);
        });
      }

      // Only apply tagging during development and in the browser/client bundle
      if (options.dev && !options.isServer) {
        // Add Snoop tagging loader for JSX/TSX files
        config.module = config.module || {};
        const moduleConfig = config.module as { rules?: unknown[] };
        moduleConfig.rules = moduleConfig.rules || [];

        // Add Snoop tagging loader before other loaders
        moduleConfig.rules.unshift({
          test: /\.(jsx|tsx)$/,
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

      return typeof typedNextConfig.webpack === 'function'
        ? typedNextConfig.webpack(config, options)
        : config;
    },

    // Turbopack configuration - add tagging loader
    // Note: Turbopack config API is not stable yet, skipping for now
    // Users can add turbopack config manually in their next.config.ts if needed
    // turbopack: { ... },
  };
}

export async function startSnoopServer(opts: {
  basePath: string;
  appUrl: string;
  cache: boolean;
  runtime: boolean;
  port: number;
}): Promise<number> {
  const { createScanService } = await import('@snoopui/core/server/service.js');
  const { createSnoopMiddleware } = await import('@snoopui/core/server/http.js');
  const { createSnoopWebSocket } = await import('@snoopui/core/server/ws.js');
  const { createServer } = await import('node:http');

  const clientDir = findClientDir();
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const agentFile = resolve(__dirname, 'dist/agent/agent.js');

  const scanService = createScanService({
    cwd: process.cwd(),
    include: ['src/**/*.{jsx,tsx}'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/*.test.{js,jsx,ts,tsx}',
      '**/*.spec.{js,jsx,ts,tsx}',
      '**/*.stories.{js,jsx,ts,tsx}',
    ],
    tokens: [],
    cache: opts.cache,
  });

  const middleware = createSnoopMiddleware({
    service: scanService,
    clientDir,
    basePath: opts.basePath,
    appUrl: opts.appUrl,
    agents: { agentCount: () => 0 }, // Will be updated by WS
    agentFile,
  });

  // Wrap Connect middleware for Node.js HTTP server
  const requestListener = (req: _IncomingMessage, res: _ServerResponse) => {
    middleware(req, res, () => {
      res.statusCode = 404;
      res.end('Not found');
    });
  };

  // Create HTTP server and attach middleware
  const httpServer = createServer(requestListener);

  const port = await new Promise<number>((resolve) => {
    httpServer.listen(opts.port, () => {
      const addr = httpServer.address();
      const port = typeof addr === 'object' && addr ? addr.port : opts.port;
      resolve(port);
    });
  });

  const wsServer = createSnoopWebSocket({ service: scanService });

  // Handle WebSocket upgrades
  httpServer.on('upgrade', (req, socket, head) => {
    wsServer.handleUpgrade(req, socket, head);
  });

  // Start initial scan
  await scanService.refresh();

  return port;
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
