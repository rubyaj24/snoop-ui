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
The client is served from the adapter package: `packages/adapter-vite/dist/client`.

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

## The canvas says “Still loading the canvas…”

The canvas reports to the dashboard when its document has run. A component that
takes longer than 10 seconds (a slow module, or the first compile of a large
Next.js app) shows **Still loading the canvas…** with **Switch to App** and
**Retry**. This is a status, not an error: the view stays on Canvas, the frame
is not replaced, and the message clears as soon as the canvas reports in.
Snoop does not give up on a slow canvas. Only a positive error counts as a
failure: a rejected request (for example HTTP 431 from oversized cookies), an
adapter without canvas support, or an error the canvas reports. Those switch to
the App view with an explanation; open Canvas again to retry. An older adapter
that never sends the ready signal shows the status after 10 seconds, but its
canvas stays usable.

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

## A style source says “unknown” or “inferred”

The value is still measured; only the source label is uncertain. `unknown` means
no static rule explained the winning declaration, which is normal for CSS-in-JS,
cross-origin stylesheets, or classes assembled at runtime. `inferred` means
several source rules could produce the same runtime selector, or a Tailwind
utility was matched to the element that uses it because the generated rule has
no stable source line. Duplicate selectors in different files are the most
common cause; the label is intentionally conservative.

Check `/__snoop/styles` to see what the static index parsed. If a stylesheet is
missing from that payload, confirm it is inside `include` and not matched by
`exclude`.

## The tree shows style warnings

Style warnings are parse failures or Tailwind config problems from the static
style scan. They never fail the app or the whole scan: the affected rule is
skipped and every other rule still resolves. Open the warning for the file and
message, fix the stylesheet or config, and the plugin rescans on save.

## `/ui` conflicts with an app route

Set `basePath` in `snoop.config.ts` to a path your app does not use. See
[configuration](config.md).

## The iframe is blocked

Some apps set framing headers or a strict content security policy. Use the
dashboard's pop-out mode; the app opens in its own tab and the same local
WebSocket protocol drives measurement.

## A sweep skipped a route or measured the wrong page

Sweep routes visits each route in the preview iframe and waits up to 10 seconds
for the runtime agent to report. A route that never reports is listed as
skipped. Common causes: the page redirects to a login screen (the sweep then
measures the login page), the app blocks framing (see above), or the route does
not render any tagged element. The sweep never signs in, clicks, or submits
forms. Open the route yourself once logged in and it is measured passively.

## The scan missed a component

The MVP detects components that return JSX, including default/named exports and
`memo`/`forwardRef` wrappers. Components created by less common higher-order
patterns may be marked `INFERRED` or missed. Check the manifest `errors` array
for per-file parse warnings.

## Imports through a path alias show as unused

Snoop reads `paths` and `baseUrl` from `tsconfig.json` (or `jsconfig.json`),
following `extends`. When an `extends` entry points at no file, for example a
shared config package that is not installed, the aliases it defines are
missing, so imports through them do not resolve and components can look unused.
The scan reports this as a `tsconfig/extends` warning in the manifest `errors`
array. Install the package or fix the path, then rescan.

## A warning looks wrong

Diagnostics carry a confidence label. `INFERRED` findings are suggestions.
You can mute a rule in `snoop.config.ts`, or add the finding to the baseline.
Please report false positives with the fixture that reproduces them.

## Snoop says the baseline path is ignored or refused

The `baseline` option must be a `.json` file under `.snoop/`, for example
`.snoop/baseline.json`. Any other path is rejected, so the baseline can never
overwrite source files. `snoop scan --update-baseline` refuses such a path, and
a config that sets one fails validation. An unreadable or invalid baseline file
hides nothing and logs a warning. Fix the path or the file, then rescan. See
[Baseline](rules/README.md#baseline).

## Findings disappeared from the dashboard

If the header shows `· N known`, a baseline is hiding those findings. They are
not lost. Delete `.snoop/baseline.json`, or rerun
`snoop scan --update-baseline` after fixing issues, to change what is hidden.

## `pnpm install` fails with `ERR_PNPM_IGNORED_BUILDS` for esbuild

pnpm 10 and later skips dependency build scripts until you approve them, and
Vite needs esbuild's install script. Run `pnpm approve-builds` and select
`esbuild`, or add it to `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  esbuild: true
```

Then run `pnpm install` again.

## A leftover `package-lock.json` sits next to `pnpm-lock.yaml`

Mixing npm and pnpm in one project leaves `node_modules/.ignored` and a stale
tree behind. Pick one package manager. If you use pnpm, delete `package-lock.json`
and `node_modules`, then run `pnpm install`.

## `npm install` fails with `ERESOLVE` on Vite

Snoop supports Vite `^6.3.1`, `^7.0.0`, and `^8.0.0`. An older Vite, such as 5,
makes npm stop with an `ERESOLVE` peer dependency error. Upgrade Vite to a
supported version. Do not use `--force` or `--legacy-peer-deps` to hide it.

## The agent does not connect after install

The plugin injects the runtime agent when the dev server starts. If you added
Snoop to `vite.config.ts` while the server was running, stop the server and start
it again, then reload the app and `/ui`.

## Next.js: Snoop says port 4123 is already in use

The Next.js adapter does not fall back to another port. Stop the process using
the port, or set a different port with the `port` option of `withSnoop()` or the
`SNOOP_PORT` environment variable. The dashboard and the agent script tag use the
app origin (`/ui`, `/__snoop/agent.js`), so nothing else needs to change.

## /ui returns 500 or ECONNREFUSED on Next.js

The app proxies `/ui` to the Snoop server on port 4123. A 500 with
`ECONNREFUSED 127.0.0.1:4123` means the server never started. Check the dev
output for a `[snoop]` line: it names the reason (for example the server entry
could not be loaded, or the port is taken). Confirm `instrumentation.ts` calls
`register()` from `snoop-ui/next`, that `snoop-ui` is built when linked from a
workspace, and that Node is 22.18 or newer. Snoop finds its server by resolving
`snoop-ui` (or `@snoopui/adapter-next`) from the directory `next dev` runs in,
so start Next from the app directory, where its `package.json` lists `snoop-ui`.

## Next.js: the dashboard fails with “invalid forwarded host”

The app-origin proxy accepts only the hosts Snoop knows: `localhost` and
`127.0.0.1` on port 3000 or on the `PORT` environment variable. If you start
Next.js with `next dev -p 3001`, Snoop does not see that port and answers 403.
Set `PORT=3001` when you run `next dev`, or pass the origins to `withSnoop()`
with the `allowedOrigins` option.

## Next.js: the dashboard fails behind a tunnel or reverse proxy

A proxy in front of `next dev` adds its own `X-Forwarded-Host`, so Snoop sees a
value such as `a.example,localhost:3000`. Snoop requires an exact match and
rejects it with 403. This is deliberate. Open the app on `http://localhost:<port>`
directly instead.

## Related

- [Quickstart](quickstart.md)
- [Concepts](concepts.md)
- [Security and privacy](security.md)
