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
  applies to every socket.
- The dashboard API is read-only. Only `GET` and `HEAD` are accepted, and the
  dashboard only serves files from its own build directory. The one exception is
  `POST /__snoop/measured`, which only computes: it runs the measured rules
  (`layout/proximity`, `render/error`, `console/error`, `image/failed`,
  `layout/zero-size`, `layout/overflow`) over elements the dashboard posts and
  returns diagnostics. It needs the session token in `x-snoop-token`, rejects any
  request with a cross-origin `Origin`, sends no CORS headers, accepts at most 2 MB
  and 5000 elements, and writes nothing. `a11y/contrast` and `a11y/axe` are not
  run there because they need per-element detail that measurements do not carry.
- The per-session token is generated per dev-server session and is handed to the
  dashboard through `/__snoop/session`. It is not written to disk and never
  leaves the machine.
- Files are written only under `.snoop/` in the MVP. `snoop init` may create
  `snoop.config.ts` when it does not exist.
- Write-back is v1 and will add a preview, diff, undo, dirty-git warning, and a
  project-folder write boundary.

## What the dashboard can see

The dashboard renders your app in a same-origin iframe and reads the manifest
that the scanner produced from your source files. It does not read files outside
the project, and it does not send anything anywhere.

For style provenance, the dev server reads CSS files inside the project's
`include` scope plus any configured token files. CSS Modules pass through Vite's
own `transformRequest`, so the class map comes from the same build the app runs;
Snoop does not execute project CSS itself. The resulting style index stays on
the local dev server and is served only at `/__snoop/styles`.

## Reporting

A security policy and private reporting channel will be published before the
first public release.

## Related

- [Concepts](concepts.md)
- [Configuration](config.md)
