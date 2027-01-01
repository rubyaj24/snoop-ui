# Next.js Adapter

`snoop-ui/next` adds Snoop to a Next.js App Router app: source tagging, a
read-only dashboard, and runtime measurement. It is development-only. The adapter
supports Next.js `^15.0.0 || ^16.0.0` with both **Turbopack** and **webpack**.

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [How it works](#how-it-works)
- [Configuration](#configuration)
- [Port and origins](#port-and-origins)
- [Production safety](#production-safety)
- [Troubleshooting](#troubleshooting)

## Installation

```bash
pnpm add -D snoop-ui
```

`@snoopui/adapter-next` is an internal package that `snoop-ui` depends on.
Install `snoop-ui` and import from `snoop-ui/next`; do not depend on the scoped
package directly.

## Quick start

### 1. Run `snoop init`

```bash
pnpm exec snoop init
# or with a custom Snoop port
pnpm exec snoop init --port 4200
```

`init` detects the App Router and prints a plan before changing anything.
After you confirm (or with `--yes`), it creates `snoop.config.ts` (only if one
does not exist) and adds a development-only agent `<script>` tag to the root
layout. Steps 2 and 3 below are printed in the plan as code for you to add;
`init` does not edit `instrumentation.ts` or `next.config`. It is idempotent: a
second run reports these steps as done.

The tag loads the agent from the app's own origin (the dev proxy below forwards
it to the Snoop server), so it does not depend on the Snoop port:

```tsx
{
  process.env.NODE_ENV === 'development' && <script type="module" src="/__snoop/agent.js" />;
}
```

### 2. Add the instrumentation hook

Next.js looks for `instrumentation.ts` **next to the app directory**:

| App directory | Instrumentation file                     |
| ------------- | ---------------------------------------- |
| `app/`        | `instrumentation.ts` in the project root |
| `src/app/`    | `src/instrumentation.ts`                 |

```ts
// src/instrumentation.ts (or instrumentation.ts at the root)
export async function register() {
  // Keep Snoop out of production and out of the Edge runtime.
  if (process.env.NODE_ENV === 'production') return;

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { register: registerSnoop } = await import('snoop-ui/next');
    registerSnoop();
  }
}
```

`register()` starts the Snoop HTTP and WebSocket server. It does not inject the
agent; the layout tag from `snoop init` does that.

### 3. Wrap the Next config

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({
  // your Next.js config
});
```

### 4. Start the dev server

```bash
pnpm dev
```

- App: `http://localhost:3000`
- Dashboard: `http://localhost:3000/ui`

In development `withSnoop()` adds Next rewrites that proxy `/ui` and
`/__snoop/*` (HTTP and WebSocket) to the Snoop server on `127.0.0.1:4123`. The
dashboard, the preview iframe and the agent therefore share the app origin. The
Snoop server itself still listens on `http://127.0.0.1:4123/ui`, which keeps
working.

## Architecture

```mermaid
flowchart TD
    subgraph App["Next.js app (dev)"]
        NC[next.config.ts] -->|withSnoop| WB[Webpack pre-loader]
        NC -->|withSnoop| TP[Turbopack rules: *.tsx, *.jsx]
        WB --> TAG[data-snoop-src tags]
        TP --> TAG
        IT[src/instrumentation.ts] --> RG[register]
        LY[Root layout script tag] --> AG[Agent: /__snoop/agent.js]
    end

    subgraph Snoop["Snoop server :4123 (proxied at the app origin)"]
        RG --> HTTP[HTTP: /ui, session, manifest, styles]
        HTTP --> WS[WebSocket bridge]
    end

    subgraph Browser["Browser"]
        AG --> RT[Runtime agent]
        RT -->|measure + relay| WS
        HTTP --> UI[Dashboard /ui]
    end
```

Only the app is instrumented. The dashboard is isolated from the app's React
runtime, although it is served from the app origin through the dev proxy.

## How it works

### Source tagging

Both bundlers tag intrinsic JSX elements with
`data-snoop-src="file:line:col"` in development:

- **Webpack**: a `pre` loader runs before Next's SWC loader and tags both the
  server and client compilations. Server Components render real DOM, so both
  need the attribute.
- **Turbopack**: `turbopack.rules` points `*.tsx` and `*.jsx` at the same loader.

The loader is CommonJS (`dist/loader.cjs`) because both bundlers load it as a
CommonJS module. A file that cannot be tagged is returned unchanged with a
warning; a Snoop problem never breaks the host app's dev server.

### Server startup

`instrumentation.ts` runs in a separate module graph from `next.config.ts`.
`withSnoop()` resolves the options and shares them on `globalThis`; `register()`
reads them and starts the server once, even if Next compiles the hook more than
once.

### Agent injection

`snoop init` writes a relative script URL, `/__snoop/agent.js`. The agent derives
its HTTP and WebSocket endpoints from the URL it was loaded from, so it follows
the proxy and needs no port. An absolute URL such as
`http://127.0.0.1:4123/__snoop/agent.js` still works.

```mermaid
sequenceDiagram
    participant Next as Next.js
    participant Instr as instrumentation.ts
    participant Snoop as Snoop server :4123
    participant Browser as Browser

    Next->>Instr: register()
    Instr->>Snoop: start HTTP + WS
    Browser->>Snoop: GET /__snoop/agent.js
    Browser->>Snoop: WS connect (session token)
    Snoop->>Browser: snapshots and dashboard relay
```

### Measurement

The dashboard embeds the running app in a same-origin iframe and measures only
rendered elements. Geometry comes from DOM APIs; style values come from CSSOM.
See [Concepts](concepts.md) for the manifest and diagnostics model.

## Configuration

`withSnoop` options (below) control the server. Scan and rule settings come from
`snoop.config.ts` in the project root, the same file the Vite adapter reads:
`include`, `exclude`, `tokens`, `extractCandidate`, rule severities, `sweep`, and
`editor`. When it omits `include`/`exclude`, the adapter uses `**/*.{jsx,tsx}`
and a default exclude list (including `.next`). If the file cannot be loaded or
fails validation, the adapter prints one warning and uses those defaults; the
dev server keeps running. `basePath` and `appUrl` from `withSnoop` take
precedence over the config file. Imports through `tsconfig.json` `paths` (such as
`@/components/Card`) are resolved by the scanner.

```ts
interface SnoopNextOptions {
  /** Dashboard base path. Default: '/ui' */
  basePath?: string;
  /** App URL loaded inside the dashboard preview. Default: '/' */
  appUrl?: string;
  /** Enable the content-hash scanner cache. Default: true */
  cache?: boolean;
  /** Inject the runtime agent. Default: true */
  runtime?: boolean;
  /** Snoop server port on 127.0.0.1. Default: 4123 (or SNOOP_PORT) */
  port?: number;
  /** Extra app origins allowed to reach the server. */
  allowedOrigins?: string[];
}
```

```ts
export default withSnoop(
  {
    reactStrictMode: true,
  },
  {
    port: 4200,
  },
);
```

If `snoop.config.ts` is invalid, the adapter logs one warning and ignores the
whole file, so valid fields such as `tokens`, `sweep`, and `editor` also fall
back to defaults until the config is fixed.

Import aliases come from `tsconfig.json` or `jsconfig.json` (`paths`, `baseUrl`,
and relative `extends`). Aliases inherited from a package `extends` are not
followed.

## Port and origins

The Snoop server binds to `127.0.0.1` on a fixed port, 4123 by default. Change it
with the `port` option or the `SNOOP_PORT` environment variable (the option
wins). The value must be an integer from 1 to 65535.

The server refuses to start if the port is taken and never falls back to another
port. The layout script tag and the dashboard use the app origin, so changing the
port needs no other edit.

The HTTP API and WebSocket accept only the Snoop origin plus the app's exact
origins: `http://localhost:3000`, `http://127.0.0.1:3000`, or the port in `PORT`
when set. Add more origins with `allowedOrigins`:

```ts
export default withSnoop({}, { allowedOrigins: ['http://localhost:4000'] });
```

WebSocket connections also carry the per-session token from
`/__snoop/session`.

### Dev proxy

The rewrites apply only in `next dev`, only to requests whose `Host` is
`localhost` or `127.0.0.1` (anything else, such as `evil.example`, is not
proxied and gets the app's 404), and never reach `next build` output. The Snoop
server still checks `Host` and `Origin` itself: the proxy forwards the original
host, which must match `localhost:<PORT>` or `127.0.0.1:<PORT>`. The proxy
timeout is raised to ten minutes (`experimental.proxyTimeout`) so the WebSocket
and long test runs are not cut at Next's 30 second default. Your own `rewrites`
are kept; Snoop's rules are appended to `afterFiles`.

Notes for non-default setups:

- **`basePath`.** Next prefixes rewrite sources with `basePath`. Snoop marks its
  rules `basePath: false`, so the dashboard stays at `/ui` and the agent at
  `/__snoop/agent.js` on the origin root even when the app lives under
  `/app`. The preview iframe defaults to `http://localhost:<PORT>/app`
  (Next's `basePath` is added for you). Override with the `appUrl` option. The
  Snoop `basePath` option (default `/ui`) is unrelated to Next's.
- **`trailingSlash: true`.** Next redirects `/__snoop/ws` to `/__snoop/ws/`
  before rewrites run, and a WebSocket cannot follow a redirect, so the live
  bridge fails. Add `skipTrailingSlashRedirect: true` to the Next config in
  development.
- **`i18n`.** Only the Pages Router supports it. Next prefixes rewrites with the
  locale, so `/ui` may resolve as `/en/ui`. This is not handled; open the
  dashboard on `http://127.0.0.1:4123/ui` there.
- **`next dev -H 0.0.0.0`.** Requests through a LAN address fail the `Host`
  check and get the app's 404. Use `http://localhost:<PORT>/ui` on the same
  machine. Snoop never serves other hosts.
- **Middleware.** Rewrites run after middleware. If your matcher catches `/ui`
  or `/__snoop`, exclude them, for example
  `matcher: ['/((?!ui|__snoop|_next/static|_next/image).*)']`.

## Production safety

Snoop is dev-only at every layer:

- The webpack loader is added only when Next reports `dev`.
- Turbopack rules are added only when `NODE_ENV !== 'production'`.
- `register()` returns before importing the server in production or on the Edge
  runtime.
- The layout tag is guarded by `process.env.NODE_ENV === 'development'`, so it
  is not rendered in production.
- No rewrites, dashboard middleware, or source tags are added in production.

The demo app has a production check:

```bash
pnpm next:prod-check
```

It runs `next build` and fails if the client bundles, prerendered HTML, or
production instrumentation contain `data-snoop-src`, the agent URL, or the
adapter packages.

## File structure

```
your-app/
├── next.config.ts            # withSnoop() wrapper
├── snoop.config.ts           # created by `snoop init`
├── src/
│   ├── instrumentation.ts    # starts the Snoop server (next to src/app)
│   ├── app/
│   │   ├── layout.tsx        # dev-only agent script from `snoop init`
│   │   └── page.tsx
│   └── components/
│       └── Button.tsx
└── .snoop/                   # scan cache and manifest (gitignored)
```

## Troubleshooting

| Issue                                                  | Solution                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **No source tags in dev**                              | Make sure `instrumentation.ts` sits next to `app/` or `src/app/`, then restart `next dev`. Instrumentation files are compiled once at startup.                                  |
| **Dashboard returns 503**                              | The dashboard bundle is missing. Run `pnpm build` in the Snoop workspace, or reinstall `snoop-ui`.                                                                              |
| **Port 4123 already in use**                           | Stop the other process, or change `port`/`SNOOP_PORT`. The error message tells you exactly how.                                                                                 |
| **Agent never connects**                               | Check that the root layout has the script tag and that the app origin is on the allow-list. Under `trailingSlash: true`, set `skipTrailingSlashRedirect: true` (see Dev proxy). |
| **`/ui` on the app origin is 404**                     | Open it on `localhost` or `127.0.0.1` (other hosts are not proxied), check that middleware does not catch `/ui`, and restart `next dev` after adding `withSnoop()`.             |
| **Turbopack ignores the loader**                       | Turbopack rules require Next 15.3+. Custom loaders must be CommonJS; `dist/loader.cjs` already is.                                                                              |
| **Production warnings while loading `next.config.ts`** | The config is evaluated at build time. The warnings come from bundling the Node-only scanner into the build config; they do not affect the app bundle.                          |
| **`Forbidden: invalid Host header`**                   | DNS rebinding protection is active. Use `http://localhost:<PORT>/ui` on the app origin, or `http://127.0.0.1:<snoop port>/ui` directly.                                         |

## Demo

See `examples/demo-next/` for a working App Router demo with Server and Client
components that mirrors the Vite demo component set.

```bash
cd examples/demo-next
pnpm install
pnpm dev
# http://localhost:3000
# http://localhost:3000/ui
```

The CI fixture runs the same e2e in both bundler modes:

```bash
pnpm next:e2e          # webpack
pnpm next:e2e:turbo    # Turbopack
```

### Motion previews

| Feature         | Preview                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------- |
| **Select Card** | ![Select Card](assets/motion/Snoop%20UI%20%C2%B7%20Motion%2001%20%C2%B7%20Select%20card.gif) |
| **Inspect Gap** | ![Inspect Gap](assets/motion/Snoop%20UI%20%C2%B7%20Motion%2002%20%C2%B7%20Inspect%20gap.gif) |

## Related

- [Vite Adapter](vite-adapter.md)
- [Concepts](concepts.md)
- [Style provenance](styling/README.md)
- [Troubleshooting](troubleshooting.md)
