# Troubleshooting

Every user-facing error should eventually link to an entry here.

## The dashboard says it cannot reach the Snoop server

The dashboard is served by the Vite plugin, so the dev server has to be running
with `snoop()` in `vite.config.ts`. Restart the dev server after adding the
plugin. The dashboard also expects the API under `/__snoop`; a proxy that
rewrites paths can break it.

## The dashboard says it is not built

`/ui` returned a 503 because the dashboard bundle is missing. Build the Snoop
package with `pnpm build` (the published package ships the built dashboard).
The client is served from `dist/client`.

## Live updates show “Offline”

The WebSocket bridge could not connect. The dashboard still works: it falls
back to fetching the manifest over HTTP and shows the last snapshot it read.
Check that nothing proxies or strips WebSocket upgrades on the dev server, and
that the page origin matches the dev server host.

## The toolbar says “No app”

The dashboard is connected but the runtime agent inside your app is not. Check
that:

- `snoop()` is in the same `vite.config.ts` that the dev server used, and the
  server was restarted after adding it.
- The app is open in the preview iframe (or in a tab) and finished loading.
- The browser console has no error from the agent. A missing agent build logs
  `[snoop] The runtime agent bundle is missing`; rebuild the Snoop package with
  `pnpm build`.
- The Vite dev server can serve the app; a plugin that blocks `/@id/` requests
  or rewrites `index.html` can break injection.

## The dashboard shows the wrong components

The tree comes from the last scan. Press **Refresh** to rescan, and check
`/__snoop/status` for the scan state. If the tree is stale, the file watcher
may not see your files: check the `include` and `exclude` patterns and whether
the project sits outside the Vite root.

## The dashboard says a component is not rendered

Snoop measures the app that is actually running. If a component is not on the
current route, it has no box to measure. Navigate to a route that renders it, or
use the pop-out mode and navigate there. Elements hidden with `display: none`,
`visibility: hidden`, `opacity: 0`, or a zero-size box are treated the same way.

## Inspect clicks open links instead of selecting

Inspect mode intercepts clicks so a click can select an element. Turn Inspect
off to use the app normally. If clicks do nothing while Inspect is on, the
element may come from a dependency or from code the tagging transform skipped;
dynamic components and string-rendered markup are not tagged.

## The dashboard cannot find the source for an element

The element may come from a dependency, a dynamic class name, or code that the
tagging transform skipped. Snoop labels unknown provenance rather than guessing.
Check that the file is inside `include` and not matched by `exclude`.

## `/ui` conflicts with an app route

Set `basePath` in `snoop.config.ts` to a path your app does not use. See
[configuration](config.md).

## The iframe is blocked

Some apps set framing headers or a strict content security policy. Use the
dashboard's pop-out mode; the app opens in its own tab and the same local
WebSocket protocol drives measurement.

## The scan missed a component

The MVP detects components that return JSX, including default/named exports and
`memo`/`forwardRef` wrappers. Components created by less common higher-order
patterns may be marked `INFERRED` or missed. Check the manifest `errors` array
for per-file parse warnings.

## A warning looks wrong

Diagnostics carry a confidence label. `INFERRED` findings are suggestions.
You can mute a rule in `snoop.config.ts`, or add the finding to the baseline.
Please report false positives with the fixture that reproduces them.

## Related

- [Quickstart](quickstart.md)
- [Concepts](concepts.md)
- [Security and privacy](security.md)
