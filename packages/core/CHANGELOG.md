# @snoopui/core

## 0.7.0-alpha.0

### Minor Changes

- 7975c7b: Baselines are applied. `snoop scan --update-baseline` records the current findings as known in `.snoop/baseline.json` (sorted, unique fingerprints, no timestamp, so it can be committed). Known findings are then hidden in the dashboard and the API, the header shows how many (`· 22 known`), and `snoop scan` prints how many findings are new and how many are known. A finding that is new or whose fingerprint changed is shown. The `baseline` option must be a `.json` file under `.snoop/`; other paths are rejected, so the baseline can never overwrite source files. An unreadable baseline hides nothing and logs a warning.
- 3447efd: The isolated canvas now applies `isolation.providers` and fixtures in both adapters through one shared protocol. Wrappers nest in configured order, fixtures become default props (prop overrides win), and the canvas reports applied wrappers and load errors to the dashboard. The Vite and Next.js demos add theme and data contexts with wrappers in `snoop.config.ts`.
- c2e25a3: Add `isolation.providers`, per-component overrides and fixtures to `snoop.config.ts`. The scanner now detects provider and context needs (EXTRACTED or INFERRED) and isolation limitations per component, and `/__snoop/isolation` serves the resolved report. The reserved `providers` option is replaced by `isolation`.
- 67347ff: Isolated canvas for Next.js. `snoop init` offers to add a dev-only route, `app/snoop-canvas/page.snoop.tsx`, and the dashboard's Canvas tab then renders the selected component on its own, compiled by Next with your config, CSS and root layout. The file is a page only in `next dev` (`withSnoop()` adds the `.snoop.tsx` page extension there); `next build` ignores it, and `snoop-ui/next/canvas` is a stub outside dev. Generated files stay under `.snoop/next-canvas/`. Client components render with placeholder props; Next.js route files and server-only components open in the App view, with the reason shown. `*.snoop.tsx` files are excluded from scans by default.

  Also fixed: in development, `withSnoop()` passed Snoop's options instead of Next's (`dev`, `isServer`, …) to your own `webpack` hook.

- 64c3677: Next.js dashboard on the app origin. In `next dev`, `withSnoop()` proxies `/ui` and `/__snoop/*` (HTTP and WebSocket) to the Snoop server, so the dashboard opens at `http://localhost:3000/ui` and shares an origin with the preview iframe. The agent script tag is now `/__snoop/agent.js` and the agent finds the server from its own URL, so `SNOOP_PORT` no longer needs a layout edit. The proxy applies only to `localhost` and `127.0.0.1` hosts and is absent from production builds. Next's `basePath` is respected; with `trailingSlash: true` set `skipTrailingSlashRedirect: true`. The previous `http://127.0.0.1:4123/ui` address keeps working.
- a2292c8: The Props tab has controls for every declared prop: text, number, On/Off, a select for literal unions, a JSON editor with validation for objects and arrays, a logged stub for functions, text for `ReactNode`, and a read-only reason for types that cannot be sent as JSON. Changes re-render the isolated canvas in place on Vite and Next.js through a validated `postMessage` channel. Props layer as defaults, then `isolation` fixtures, then overrides. A Variants card switches variant props read from literal unions (Extracted) or from class prefixes (Inferred). Overrides are a preview kept in dashboard memory: `N preview overrides · Source unchanged`, with a reset per prop and for all. The demos add PostCard fixtures so it renders in the canvas.
- 288e05f: Snoop now reuses existing Storybook stories without Storybook installed. The scanner reads `.storybook/main.*` `stories` globs and CSF2/CSF3 story files as text (never executed), keeps literal `meta.args` and story args, marks stories with a custom `render`, `decorators`, `loaders` or `play` as needing Storybook, and links each file to its component through the `meta.component` import (Extracted) or the file name (Inferred). The manifest gains an optional `storybook` field. In `/ui`, a Storybook tab lists the selected component's stories as chips, renders the picked story in the isolated canvas with its args and the configured wrappers, and shows the current story, its args and which components have no stories. Without Storybook, the tab shows the `storybook init` command and the files it creates for you to copy and run; Snoop never runs it. The dashboard also refetches the isolation report after each scan.

### Patch Changes

- 3f37b22: Add the `writeback` config key (off by default, not active yet) and the building blocks for source write-back: a pure edit planner that locates an element from its `data-snoop-src` value and splices an existing literal `className` or static `style` value, a line diff, SHA-256 stale-file hashing, and the `.snoop/writes/` undo journal with its JSON Schema. Nothing writes to your source in this release.
- a43630d: A list-valued `providers` override in `isolation.components` that names a provider missing from `isolation.providers` now logs a warning and shows an "Unknown provider" card in the Providers panel. Both name the unknown provider and list the known names. Before, the override silently produced an empty wrapper chain.
- 7400a3d: Fix the States tab. Forcing `:hover`, `:focus`, `:active`, `:focus-visible` and `:focus-within` now changes the element's computed style (the agent mirrors those rules onto an attribute selector), including in the Next.js agent, which ignored the command before. Checked boxes stay checked while the preview re-measures, Detected Variants and Element Classes show the element's real classes, and the responsive width now survives switching between Canvas and App and can exceed the pane (it scrolls).

  Forced pseudo-states now also cover natively nested rules (Tailwind v4 `hover:` utilities) and follow CSS changes while a state is forced. Detected Variants no longer lists Tailwind `size-4` or `color-*` classes.

## 0.6.5

No changes in this release.

## 0.6.4

### Patch Changes

- 3793a40: The dashboard no longer says the app is connected because some other agent connected, such as another browser tab with the app open or another dashboard's preview. It now shows connected only once its own preview's agent is ready, and the bridge tells each dashboard when its own preview disconnects, even while other agents stay open.
- b912d5b: `a11y/axe` now works with Next.js. The Next Snoop server serves axe-core at `/__snoop/axe-core.js` (with the same origin checks as the agent script), and the Next agent loads it after sending the selected element's styles, as the Vite agent does. Enable the rule with `'a11y/axe': 'warning'`.
- ede222b: `component/extract-candidate`: changing its thresholds no longer changes `manifest.json` (the scanner records blocks against fixed floors of 6 elements, or 5 text nodes on a page, and the rule applies your thresholds). Fingerprints now include the owning component, so adding an identical block in another component of the same file no longer shifts existing fingerprints; fingerprints from earlier versions do not match. The rule reports at most 50 findings across the project, as well as five per file.
- cfdf8f4: The npm homepage link points to https://snoopui.vercel.app.
- 32d2e24: `prop/missing-required` now checks JSX call sites. It used to match CSS Module class names against component names and report every required prop of a matching component, and it never looked at how components were called. It now reports `<Card>` calls that omit a required prop (non-optional, no default; JSX children count as `children`), at the call site, and skips calls that spread props. The manifest's `usageSites` gain `props` and `spread` (defaults keep older manifests valid), and the scanner cache moves to `scanner.v6.json`.
- 4ba19e9: Package metadata matches what ships. `@snoopui/core` builds `scanner/containment.js` and `styles/provenance.js`, which it already exported but never shipped, and drops the `exports` entries for `schema/*`, `scan/diff.js`, `styles/selector.js` and `rules/*`, whose files were never built either. `@snoopui/runtime` no longer declares type files it does not ship.
- b35ed0a: `render/error` now reports. It never fired before: the rule looked for a tag name that measurements never carry. It now reports an error boundary fallback marked with `data-snoop-error-boundary="true"` (render it on your boundary's fallback element; React gives no DOM signal for a caught error, and Snoop does not read React internals). The agent no longer marks elements from window `error` events, which would have reported failed images as render errors.
- 30ed475: The scan warns when a tsconfig `extends` points at no file (for example a shared config package that is not installed). Path aliases defined there were silently ignored, so imports through them did not resolve and components could look unused. The warning is a `tsconfig/extends` entry in the manifest `errors` array.
- f242e33: Smaller installs: `@snoopui/adapter-vite` no longer depends on `@snoopui/unplugin`, and `@snoopui/core` no longer depends on `react-docgen-typescript`, `cac` or `postcss-value-parser`. None of them was imported.

## 0.6.3

### Patch Changes

- bbb2c57: Fix `a11y/contrast` and `a11y/axe`, which never reported: the dashboard now posts the selected element's detail to `POST /__snoop/measured` and Quality shows their findings for the selection. `a11y/contrast` uses 3:1 for large text, skips transparent or translucent backgrounds and colours it cannot parse, and blends translucent text. `token/overridden` now reports a scoped selector that redefines a root design token (theme selectors excluded) instead of duplicating `token/hardcoded-match`. The Diff page lists JSX changes instead of `[object Object]`. Next.js: production builds replace the Snoop imports with an inline no-op so nothing is bundled or traced, dev keeps the Snoop server external, and Turbopack dev no longer fails when `@babel/preset-typescript` is not installed. `ws` is bumped to 8.23.4.

## 0.6.2

### Patch Changes

- fafa03a: The dashboard now controls only its own preview. Relay messages carry an optional `frame` id taken from the preview iframe's name, so the same app open in another tab (for example through **Open app**) no longer turns on Inspect or Isolate, follows the selection, or mixes its measurements into the Inspector and route findings. Older agents and dashboards without frames keep working. Isolate turns off when you switch to Canvas, Inspect shows a notice in App mode and reads **Inspect (paused)** during a route sweep, and the Box model and Skeleton toggles moved into the Inspector sections they control.

  The header no longer shows "Connected" and "App connected" while everything works. It shows "Offline, retrying" only when live updates from the dev server stop; a preview that has not connected is still explained in the workspace.

- cd4e6ad: Security hardening. The WebSocket bridge refuses frames over 8 MB instead of buffering them; the canvas and axe-core Vite plugins are marked `apply: 'serve'` so they can never take part in a production build; the component test runner skips test file names that start with `-`, which the runner would read as an option; and editor links built in the Inspector URL-encode the file path, as the Usage map already did.
- 2eff147: Smaller install. The published packages no longer include sourcemaps; `@snoopui/core` shares code between its entry points instead of duplicating the scanner and server in each one; and `@snoopui/adapter-vite` ships axe-core's minified browser build as `dist/axe.min.js`, read only when the dashboard requests it, instead of inlining the full build into `vite.js`. Unpacked size across the seven packages drops from about 6.7 MB to 1.3 MB, with no behaviour change.

## 0.6.1

### Patch Changes

- 9efe622: Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports count toward the usage map and dead-code detection. The Vite adapter passes string-keyed `resolve.alias` entries to the scanner. The Next adapter now loads `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults, so Next projects honor include/exclude, tokens, sweep and editor settings that were previously ignored, and `loadConfig` accepts `defaults` and `skipFile`. The `/ui/usage` page is reworked with compact rows, counts, expandable details, search, sort, and inferred-reason labels. The bundle-size gate and quickstart e2e now measure published artefacts.
- 9bf1e4f: Alias resolution follows package `extends` (such as `@tsconfig/next/tsconfig.json`) from `node_modules` and keeps `#`-prefixed aliases, stripping only a trailing `?query` or `#hash`. Instance stepping uses one ordering in the agent and dashboard, and call sites sort by code unit instead of locale. A route sweep no longer overwrites a result when several routes redirect to the same final route, lists the redirects, and shows the 10 s per-route timeout. A token used only inside another token's definition is no longer reported as unused. The Vite adapter now serves axe-core's browser build, so accessibility results reach the dashboard.
- 1474ad3: The dashboard no longer sticks on "Reading element styles…", "Waiting for the app to connect", or an empty component list. API requests time out with a plain message, the agent answers a selection with no rendered element using a new additive `detail-missing` message, element styles are sent before axe-core results, a failed axe-core load is not retried on every selection, WebSocket reconnects back off, a connection hint with Retry appears after a few seconds, the Explorer shows a scanning state until the first scan finishes, and Usage tab counts follow the search filter.

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

## 0.5.0

### Minor Changes

- Release 0.5: Cascade, Impact, Diff dashboard UI (0.6 features)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle

## 0.4.2

### Patch Changes

- Polish 0.6 dashboard UI (Cascade, Impact, Diff views)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle

## 0.4.1

### Patch Changes

- Fix build errors in 0.6 dashboard UI (Cascade, Impact, Diff views)
  - Remove duplicate variable declarations in diff-page.tsx
  - Add missing isDiffPath export in usage.ts
  - Fix formatLocation import in cascade-view.tsx
  - Inline formatDiffMarkdown to avoid server-only import in client bundle
  - Add schema and scan/diff subpath exports to core package.json

## 0.4.0

### Minor Changes

- ## 0.4: Usage Map & Dead Code
  - **`usageMap`** in manifest: transitive renderers for each component (who renders what, including indirect)
  - **`deadComponents`** in manifest: exported components never rendered or referenced (entry points like `App`, `main.*`, page globs, module-level JSX, dynamic imports, value references excluded)
  - **`unusedExports`** in manifest: exports never imported, with reason (`barrel-file`, `re-export`, `unused`)
  - **`/ui/usage`** dashboard view with three tabs:
    - **Clusters**: Hubs (≥5 users), Shared (2–4), Single use (1), Not rendered (0)
    - **Dead components**: list with file, export name
    - **Unused exports**: list with file, export name, reason
  - Scanner handles barrel file re-exports correctly

  ## 0.5: States & Variants Panel
  - **Pseudo-state toggles** in Inspector → States tab: force `:hover`, `:focus`, `:active`, `:focus-visible`, `:focus-within` on selected element
  - **Variant detection**: auto-detects variant-like classes (`variant-*`, `size-*`, `theme-*`, `mode-*`, `color-*`, `state-*`)
  - **Responsive preview / Media-query slider**: preset widths (Mobile 375px, Tablet 768px, Desktop 1024px, Wide 1440px) + custom input
  - **Element classes list**: all classes on selected element
  - Protocol extensions: new `pseudo` and `viewport` message types
  - Runtime agent injects `data-snoop-pseudo` attribute and CSS for forced states

  ## Other Changes
  - Default `include` pattern widened to `src/**/*.{js,jsx,ts,tsx}` (was `{jsx,tsx}` only) to catch barrel files
  - Golden manifest updated for demo fixtures
  - Browser parity tests pass (5/5): geometry, computed styles, click-to-source, provenance

### Patch Changes

- Measured rule fingerprints are now `file:Component:tag@dLine:col`, where `dLine` is the line offset inside the smallest enclosing component from the manifest. They no longer depend on which elements were measured, so they match across routes, scroll positions and sibling sets, and survive edits above the component. Existing baseline entries for `layout/proximity`, `render/error`, `console/error`, `image/failed`, `layout/zero-size` and `layout/overflow` no longer match and must be re-added.

  `snoop scan` and the dev server now apply `rules` severities and `'off'` from `snoop.config.ts`. Passive route recording drops elements when the preview navigated before they settled. Default `pageGlobs` now cover `apps/*` and `packages/*` layouts.

## 0.3.0

### Minor Changes

- 1389edd: Add 11 new read-only rules (0.3 rules depth, pulled from v1):

  - `token/duplicate` — same token defined in multiple files
  - `token/overridden` — local value shadows a design token
  - `selector/leak` — global CSS selector may leak into components
  - `prop/missing-required` — required component prop not provided
  - `render/error` — error boundary caught a render error
  - `console/error` — console.error in component subtree
  - `image/failed` — image failed to load (naturalWidth === 0)
  - `layout/zero-size` — rendered element has 0×0 rect
  - `layout/overflow` — unintended scrollable overflow
  - `a11y/contrast` — text contrast below WCAG AA (4.5:1)
  - `a11y/axe` — axe-core accessibility violations (lazy-loaded, off by default)

  All rules include severity, confidence, stable fingerprints, and optional fix previews.
  No write-back; read-only diagnostics only.

  Config defaults added to `snoop.config.ts` (all off except `a11y/axe` which is off by default).

## 0.2.0

### Minor Changes

- b83d17d: Ship the `layout/proximity` and `style/redundant-rules` diagnostics from the
  published core package, honor per-rule severities from `snoop.config.ts`, and
  validate relay payloads before they reach the dashboard or runtime agent. Add
  `layoutProximity.px` to the config schema and generated JSON schema.

## 0.1.0

### Minor Changes

- "Add Next.js adapter (@snoopui/adapter-next) with Webpack loader tagging, /ui rewrites, and instrumentation hook"
