# @snoopui/adapter-vite

[![npm version](https://img.shields.io/npm/v/@snoopui/adapter-vite)](https://www.npmjs.com/package/@snoopui/adapter-vite)
[![npm downloads per week](https://img.shields.io/npm/dw/@snoopui/adapter-vite)](https://www.npmjs.com/package/@snoopui/adapter-vite)
[![npm downloads per month](https://img.shields.io/npm/dm/@snoopui/adapter-vite)](https://www.npmjs.com/package/@snoopui/adapter-vite)
[![total npm downloads](https://img.shields.io/npm/dt/@snoopui/adapter-vite)](https://www.npmjs.com/package/@snoopui/adapter-vite)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/@snoopui/adapter-vite)](https://socket.dev/npm/package/@snoopui/adapter-vite)

The Snoop Vite plugin. It scans the project, tags JSX with source locations,
serves the `/ui` workspace, relays the runtime agent's messages, and serves the
isolated component canvas, all inside your Vite dev server. Users normally get
it through [`snoop-ui`](../../snoop-ui/docs/README.md) as `snoop-ui/vite`.

The plugin uses `apply: 'serve'`. It adds nothing to a production build.

## Usage

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

Start your normal dev server and open `/ui` on its origin, for example
`http://localhost:5173/ui`. Snoop runs on the Vite server; it does not open a
separate port. (The Next.js adapter is the one that uses port 4123.)

The examples list `snoop()` before the React plugin. The main plugin runs with
`enforce: 'pre'`, so the source-tagging transform sees the original JSX.

## What the plugin registers

`snoop()` returns three plugins:

| Plugin name      | Role                                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `snoop:axe-core` | Serves the `axe-core` browser build at `/__snoop/axe-core.js` for the `a11y/axe` rule                                              |
| `snoop-ui`       | The main plugin. Tags source, injects the runtime agent (`virtual:snoop-agent`), starts the scan service, middleware and WebSocket |
| `snoop:canvas`   | Serves the isolated component canvas at `/__snoop/canvas.html`, mounting the selected component from its manifest location         |

In `configureServer` the main plugin:

1. Loads `snoop.config.ts` with `loadConfig`.
2. Creates the scan service from `@snoopui/core`, passing Vite's `resolve.alias`
   entries and a CSS Modules class-name resolver backed by Vite's own transform.
3. Mounts the HTTP middleware (`/__snoop/*` API and the dashboard) and the
   WebSocket bridge. Origins are checked against the dev server's host and port.
4. Rescans on file changes using Vite's watcher; it does not start a second one.

The initial style scan waits for Vite's `listening` event, because CSS Modules
resolution needs a running dev server.

## Options

```ts
snoop({
  basePath: '/ui', // where the dashboard is served; defaults to config dashboard.basePath
  appUrl: '/', // app URL loaded in the preview iframe
  cache: true, // content-hash scan cache
  runtime: true, // inject the runtime agent
});
```

All options are optional. Everything else comes from `snoop.config.ts` (see the
[configuration reference](../../../docs/config.md)). The exported type is
`SnoopPluginOptions`.

## Isolated canvas

Canvas mode renders the selected component on its own page. The component comes
from the manifest's source location, and the plugin refuses files outside the
project root, absolute or `..` paths, and dynamic export names. Providers and
fixtures come from configuration, not from guessing React internals. Next.js has
no isolated canvas yet and uses App mode.

## Requirements

- Vite `^6.3.1 || ^7.0.0 || ^8.0.0` (peer dependency)
- Node `>=22.18.0`, ESM only

Depends on `@snoopui/core` and `@snoopui/runtime`.

## Development

```bash
pnpm --filter @snoopui/adapter-vite build   # tsup, then the dashboard client
pnpm --filter @snoopui/adapter-vite test
pnpm --filter @snoopui/adapter-vite typecheck
```

The build also bundles the dashboard. Its source is the repo-level `src/client`
(Preact and plain CSS), which `vite.client.config.ts` builds into `dist/client`.
Tests cover the plugin hooks, tagging, canvas component resolution and the
production-leak safety check.

## License

MIT. See [LICENSE](../LICENSE).
