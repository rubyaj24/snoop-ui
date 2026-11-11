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

## Local server protections

- The dev bridge is intended for `127.0.0.1` only. If the Vite server is exposed
  on a network interface, Snoop warns and write endpoints will refuse requests.
- WebSocket connections validate the origin and a per-session token.
- Files are written only under `.snoop/` in the MVP. `snoop init` may create
  `snoop.config.ts` when it does not exist.
- Write-back is v1 and will add a preview, diff, undo, dirty-git warning, and a
  project-folder write boundary.

## Reporting

A security policy and private reporting channel will be published before the
first public release.

## Related

- [Concepts](concepts.md)
- [Configuration](config.md)
