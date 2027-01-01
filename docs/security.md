# Security and privacy

Snoop is local-first and intentionally boring about data.

## What runs

- A Vite dev-server plugin, only with `apply: 'serve'`.
- A local WebSocket bridge for measurement and dashboard commands.
- A browser runtime agent injected in development only.
- A CLI that scans files in the project directory.

## What never happens

- No telemetry, analytics, or crash reporting.
- No outbound network requests at install time or runtime.
- No AI service or key handling in core.
- No production build changes. The plugin does not run for production builds.
- No source writes during measurement. The tagging transform changes the code
  in memory as the dev server compiles it; the file on disk is untouched.

## The runtime agent

The agent is bundled ahead of time and served by the dev server to the app
document. It opens one WebSocket to the local bridge and stays idle until a
dashboard asks for measurements or inspect mode. It reads only the DOM of the
app it runs in: geometry, computed style, and the `data-snoop-src` attributes
that the tagging transform added. It does not read files, `localStorage`,
cookies, or anything outside the app document, and it sends nothing anywhere
except the local bridge.

## Local server protections

- The dev bridge is intended for `127.0.0.1` only. If the Vite server is exposed
  on a network interface, Snoop warns and write endpoints will refuse requests.
- WebSocket connections validate the origin and a per-session token. A browser
  page on another site cannot open the bridge, and a native client without an
  `Origin` header is allowed because it cannot be driven by a web page.
- The Next.js adapter binds its server to `127.0.0.1` on a fixed port (4123 by
  default). It allows only the app origins you list (`http://localhost:3000` and
  `http://127.0.0.1:3000` by default) on the WebSocket and on
  `/__snoop/session`, by exact match with no wildcard. The token check still
  applies to every socket. In development it also proxies `/ui` and `/__snoop/*`
  through the app origin, but only for `localhost` and `127.0.0.1` hosts.
- Every Snoop route checks the `Host` header against the address the server is
  bound to (`127.0.0.1:<port>` or `localhost:<port>`), which blocks DNS
  rebinding. On a dev server exposed with `--host`, requests that arrive through
  a LAN address are refused, so the dashboard only works from the same machine.
- The dashboard API is read-only. Only `GET` and `HEAD` are accepted, and the
  dashboard only serves files from its own build directory (paths that resolve
  outside it are refused). One exception is
  `POST /__snoop/measured`, which only computes: it runs the measured rules
  (`layout/proximity`, `render/error`, `console/error`, `image/failed`,
  `layout/zero-size`, `layout/overflow`) over elements the dashboard posts and
  returns diagnostics. It needs the session token in `x-snoop-token`, rejects any
  request with a cross-origin `Origin`, sends no CORS headers, accepts at most 2 MB
  and 5000 elements, and writes nothing. The dashboard also posts the selected
  element's detail there, so `a11y/contrast` and `a11y/axe` run on the selected
  element only.
- `GET /__snoop/stories?component=<id>&story=<id>` returns the literal args of
  one scanned story to the canvas. It has the same guards as
  `/__snoop/measured` (session token, same-origin only, no CORS, Host check),
  validates both parameters, reads only the manifest, and answers 413 with a
  plain message for args over 1 MB.
- `GET /__snoop/tests?component=<id>` runs the project's own tests for one
  component. It has the same guards as `/__snoop/measured` (session token,
  same-origin only, no CORS). The component must be in the manifest; Snoop then
  runs the local `vitest` or `jest` from `node_modules/.bin` with an argument
  list, never a shell, only on test files found next to that component, with a
  60 second timeout that kills the whole process group. It writes a temporary
  JSON report under the system temp directory and deletes it.
- WebSocket frames larger than 8 MB are refused instead of buffered.
- The per-session token is generated per dev-server session and is handed to the
  dashboard through `/__snoop/session`. It is not written to disk and never
  leaves the machine.
- Files are written only under `.snoop/`. `snoop init` may create
  `snoop.config.ts` when it does not exist. Snoop never writes your source
  files; source write-back is not implemented.

## What code in your app can reach

With the Vite adapter the dashboard is served from your dev server, so it shares
an origin with your app. Any script running in your app's pages during
development, including its dependencies, can read the session token from
`/__snoop/session` and then use the dashboard API: read the manifest, styles and
diagnostics, drive the agent over the WebSocket, and run the project's tests
through `/__snoop/tests`. That is the same trust such code already has, since it
can fetch your source files from the dev server directly. Pages on other sites
cannot: they fail the `Host`, origin and token checks.

With Next.js, `withSnoop()` proxies `/ui` and `/__snoop/*` through the app
origin, so the same applies: XSS or third-party scripts in the dev app can read
the token from `/__snoop/session` and reach the bridge. The CORS allowlist
already admitted those pages, so this is not new exposure.

The agent loads axe-core by fetching `/__snoop/axe-core.js` and evaluating it:
from your Vite dev server, or with Next.js from the Snoop server on
`127.0.0.1`, which serves it with the same origin checks as `/__snoop/agent.js`. An app whose Content Security Policy forbids `unsafe-eval`
in development does not get `a11y/axe` results; nothing else is affected.

## What the dashboard can see

The dashboard renders your app in a same-origin iframe and reads the manifest
that the scanner produced from your source files. It does not read files outside
the project, and it does not send anything anywhere.

For style provenance, the dev server reads CSS files inside the project's
`include` scope plus any configured token files. CSS Modules pass through Vite's
own `transformRequest`, so the class map comes from the same build the app runs;
Snoop does not execute project CSS itself. The resulting style index stays on
the local dev server and is served only at `/__snoop/styles`.

## Dependency advisories

CI runs `pnpm audit --prod --audit-level high` on every push, so a known
high-severity advisory in anything the published packages install fails the
build. Dev tooling is kept on patched versions through `overrides` in
`pnpm-workspace.yaml`.

One documented exception: `examples/demo-legacy` stays on Vite 6.3.1, the
oldest Vite the peer range supports, so CI keeps testing it. Its Vite advisories
are listed under `auditConfig.ignoreGhsas` with the reason. The fixture is never
published and its dev server only runs locally and in CI. Your own app uses
whatever Vite you install; Snoop does not install Vite for you.

## Reporting

A security policy and private reporting channel will be published before the
first public release.

## Related

- [Concepts](concepts.md)
- [Configuration](config.md)
