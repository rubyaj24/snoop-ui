# Concepts

Snoop has one data model shared by the dashboard, CLI, CI, and future tools.

## Manifest

The manifest is a deterministic JSON document describing components and how they
use each other. Its default location is `.snoop/manifest.json`. See the
[schema reference](schema.md).

## Scanner

The scanner reads files matched by `include` (default `src/**/*.{jsx,tsx}`),
skipping `exclude` and build output. It discovers components from exported
declarations, including default exports and `memo` / `forwardRef` wrappers, and
records their props, source location, and export name.

The graph has two edge kinds:

- `renders` comes from JSX usage of an imported or local component.
- `imports` is added only when a module has a single component, so the scanner
  never guesses which sibling in a multi-component module owns an import.

JSX edges are `EXTRACTED` because the source proves the relationship. A broken
file becomes an entry in `manifest.errors`; it never aborts the scan. Parsed
files are cached by SHA-256 content hash in
`.snoop/cache/scanner.v6.json`, so a rescan only re-parses changed files. The
cache is an optimization: corrupt or unreadable cache data is ignored.

Imports resolve through named, aliased (`export { default as Button }`), and star
(`export *`) re-exports, and through `import * as UI` namespaces. A re-export
cycle ends without a result. Relative imports, `paths` and `baseUrl` from
`tsconfig.json` (or `jsconfig.json`, following relative `extends`), and the Vite
`resolve.alias` entries with string keys all resolve to scanned files, so `@/components/Card`
produces the same edges as `./components/Card`. A tsconfig that cannot be read
is ignored. Package imports are not followed. `manifest.usageMap`, `deadComponents`, and
`unusedExports` are built from those edges. A component is not dead when it is
`App`, lives in `main.*` or a page file (`extractCandidate.pageGlobs`), is
rendered outside any component (`createRoot(...).render(<Shell />)`, route
tables), is imported with `import()`, or is passed as a value
(`component={Page}`, `{ Component: Page }`, `withAuth(Page)`). A component that
renders only itself is still dead. `unusedExports` reason `re-export` means a
barrel forwards the component but nothing imports it, and `barrel-file` means the
component lives in a file that itself re-exports others. The imports graph is the
`imports` edges, which exist only for single-component modules. The dashboard
shows all of this at `/ui/usage`, including clusters by usage frequency (see
[UI reference](ui-reference.md)).

## Diagnostics

A diagnostic is a problem with a source range, severity, confidence, message,
optional fix, and a stable fingerprint. Diagnostics are separate from the
manifest so they can be consumed by a CLI or CI job later.

## Confidence

- `EXTRACTED` means Snoop read the fact directly from source or the browser.
- `INFERRED` means Snoop matched it indirectly, for example a numeric value near
  a token or a source line that could not be mapped unambiguously.

The dashboard labels both. Rules should prefer fewer `INFERRED` findings over
more coverage.

## Baseline

A baseline stores fingerprints of known diagnostics so a first scan is not a
wall of warnings. The fingerprint intentionally excludes line numbers, so an
edit elsewhere in the file does not resurface an issue. Known findings are hidden
by default and counted in the header; see [Baseline](rules/README.md#baseline).

## Dev-only model

Snoop is a dev tool. The Vite plugin uses `apply: 'serve'`, and the runtime agent
and source tags must be absent from production builds. See
[security and privacy](security.md).

## Dashboard and dev server

The Vite plugin serves a read-only dashboard at `basePath` (default `/ui`) and
a small API under `/__snoop`:

- `/__snoop/session` returns a per-session token, the dashboard path, the
  preview URL, and `capabilities`: the framework (`vite`, `next`), React and
  Tailwind versions, and the local test runner, read from the project's
  `package.json`.
- `/__snoop/manifest` returns the current manifest, in exactly the shape that
  `snoop scan` writes to disk.
- `/__snoop/status` returns the scan state (`idle`, `scanning`, `ready`,
  `error`), file and component counts, the number of connected runtime agents,
  and the time of the last scan.
- `/__snoop/styles` returns the static style index: tokens, parsed CSS rules,
  inline-style locations, and style parse warnings. It is separate from the
  manifest and described in the [schema reference](schema.md).
- `/__snoop/health` is a liveness probe.
- `/__snoop/ws` is the WebSocket bridge. It sends the current snapshot on
  connect and pushes a new snapshot after every scan.

The bridge also relays measurement traffic. Dashboards connect with
`role=dashboard`, runtime agents connect with `role=agent`, and the server
forwards `relay` messages from one side to the other. It never interprets the
payload. Dashboards can still send `ping` (answered with `pong`) and `refresh`
(rescan now); agents cannot trigger a rescan. Requests must carry a matching
`Origin` header and the session token from `/__snoop/session`.

Scans are incremental in practice: the plugin uses Vite's own file watcher,
debounces change events, and re-runs the scanner, which reuses its
content-hash cache. A failed file becomes a warning in the dashboard, never a
failed server.

The dashboard renders the component tree, the detail of the selected
component, the preview iframe, and any scan or style warnings. The detail panel
also shows measured geometry and computed style for components that are rendered
in the running app, with a **Source** column that points each property at its
origin.

## Source tagging

While the dev server compiles a file, the plugin inserts a
`data-snoop-src="file:line:col"` attribute into every intrinsic JSX element. The
transform edits the original source text instead of regenerating it, so
formatting and comments are preserved. Components, member expressions,
fragments, and elements that already carry the attribute are left alone, and an
unparsable file is returned untouched.

Snoop does not depend on React fiber internals or `_debugSource`; React 19
removed them. The scanner builds a containment index from component source
ranges, and the dashboard maps a tagged element to the innermost component whose
range contains it. That is how **Inspect** turns a click in the app into a
selected component.

## Measurement model

The dashboard embeds the running app in a same-origin iframe. The runtime agent
lives inside the app, measures rendered elements, and draws the overlay in the
app document. A pop-out tab is the fallback when framing is blocked.
Components that are not rendered on the current route are shown as not rendered
rather than guessed.

The agent measures visible tagged elements with the browser's own
`getBoundingClientRect`. Zero-size, `display: none`, `visibility: hidden`, and
`opacity: 0` elements are skipped, because they are not rendered. Full computed
style is sent for one selected element, not for every element, so the agent
stays cheap.

The geometry parity test compares Snoop's numbers with the browser's own values
within 1px. If they disagree, that is a bug, not a rounding preference.

## Style provenance

Style data travels in two parts. The runtime agent sends the matched CSSOM rules
and inline declarations for the selected element; the static style index sends
parsed rules with `file:line` and tokens. The resolver joins them per property:
the browser decides which declaration won, and the index says where that
declaration was written.

A match is `EXTRACTED` when exactly one source rule explains the winning
declaration. It is `INFERRED` when several source rules share the runtime
selector, or when a Tailwind utility has no stable source line. A property that
cannot be mapped at all is labelled `unknown`; the value is still shown rather
than hidden.

CSS Modules are matched through the generated class map from Vite's own
`transformRequest`, so the runtime selector maps back to the original module and
line. Tailwind v3 theme values come from Tailwind's own `resolveConfig`, keeping
only values that differ from the default theme; Tailwind v4 values come from CSS
`@theme` variables. Dynamic class names are read-only and labelled.

## Scope

The MVP is read-only. Editing, diffs, undo, and CI gating are v1 work. See the
[rules overview](rules/README.md) for the diagnostics that ship first.
