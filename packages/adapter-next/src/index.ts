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
}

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
  const {
    basePath: _basePath = '/ui',
    appUrl: _appUrl = '/',
    cache: _cache = true,
    runtime: _runtime = true,
    port: _port = 0,
    _phase,
  } = options;

  // Only apply during development
  const _isDev = process.env.NODE_ENV !== 'production';

  const typedNextConfig = nextConfig as NextConfigWithRewrites;

  return {
    ...nextConfig,
    // Add rewrites for Snoop dashboard and API
    async rewrites() {
      const baseRewrites = await (typedNextConfig.rewrites ? typedNextConfig.rewrites() : []);
      return [
        ...baseRewrites,
        {
          source: '/ui/:path*',
          destination: '/ui/:path*',
        },
        {
          source: '/__snoop/:path*',
          destination: '/__snoop/:path*',
        },
      ];
    },

    // Webpack configuration
    webpack(config: Record<string, unknown>, options: Record<string, unknown>) {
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
              loader: require.resolve('./loader.js'),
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

    // Turbopack configuration is not included - Turbopack doesn't have a stable loader API yet.
    // Users can add turbopack config manually in their next.config.ts if needed.
  };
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
