import type { Plugin } from 'vite';

export interface SnoopPluginOptions {
  /**
   * Where the dashboard is served. Defaults to `/ui` and can be changed if the
   * host app already owns that route.
   */
  basePath?: string;
  /**
   * The app URL loaded inside the dashboard preview iframe. Defaults to `/`.
   */
  appUrl?: string;
}

/**
 * M0 skeleton. The dev middleware, manifest API, WebSocket bridge, and runtime
 * injection are implemented in M2 and M3.
 */
export function snoop(_options: SnoopPluginOptions = {}): Plugin {
  return {
    name: 'snoop-ui',
    apply: 'serve',
    configResolved() {
      // M2: capture the resolved Vite config and start the scanner.
    },
    configureServer() {
      // M2: serve /ui and the /__snoop endpoints.
    },
    transformIndexHtml() {
      // M3: inject the browser runtime agent in dev only.
      return [];
    },
  };
}

export default snoop;
