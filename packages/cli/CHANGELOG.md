# @snoopui/cli

## 0.7.0-alpha.0

### Minor Changes

- 7975c7b: Baselines are applied. `snoop scan --update-baseline` records the current findings as known in `.snoop/baseline.json` (sorted, unique fingerprints, no timestamp, so it can be committed). Known findings are then hidden in the dashboard and the API, the header shows how many (`· 22 known`), and `snoop scan` prints how many findings are new and how many are known. A finding that is new or whose fingerprint changed is shown. The `baseline` option must be a `.json` file under `.snoop/`; other paths are rejected, so the baseline can never overwrite source files. An unreadable baseline hides nothing and logs a warning.
- 67347ff: Isolated canvas for Next.js. `snoop init` offers to add a dev-only route, `app/snoop-canvas/page.snoop.tsx`, and the dashboard's Canvas tab then renders the selected component on its own, compiled by Next with your config, CSS and root layout. The file is a page only in `next dev` (`withSnoop()` adds the `.snoop.tsx` page extension there); `next build` ignores it, and `snoop-ui/next/canvas` is a stub outside dev. Generated files stay under `.snoop/next-canvas/`. Client components render with placeholder props; Next.js route files and server-only components open in the App view, with the reason shown. `*.snoop.tsx` files are excluded from scans by default.

  Also fixed: in development, `withSnoop()` passed Snoop's options instead of Next's (`dev`, `isServer`, …) to your own `webpack` hook.

- 64c3677: Next.js dashboard on the app origin. In `next dev`, `withSnoop()` proxies `/ui` and `/__snoop/*` (HTTP and WebSocket) to the Snoop server, so the dashboard opens at `http://localhost:3000/ui` and shares an origin with the preview iframe. The agent script tag is now `/__snoop/agent.js` and the agent finds the server from its own URL, so `SNOOP_PORT` no longer needs a layout edit. The proxy applies only to `localhost` and `127.0.0.1` hosts and is absent from production builds. Next's `basePath` is respected; with `trailingSlash: true` set `skipTrailingSlashRedirect: true`. The previous `http://127.0.0.1:4123/ui` address keeps working.

### Patch Changes

- Updated dependencies [7975c7b]
- Updated dependencies [3447efd]
- Updated dependencies [3f37b22]
- Updated dependencies [c2e25a3]
- Updated dependencies [a43630d]
- Updated dependencies [67347ff]
- Updated dependencies [64c3677]
- Updated dependencies [a2292c8]
- Updated dependencies [7400a3d]
- Updated dependencies [288e05f]
  - @snoopui/core@0.7.0-alpha.0

## 0.6.5

### Patch Changes

- @snoopui/core@0.6.5

## 0.6.4

### Patch Changes

- 32fe9d9: Remove `exports` entries that pointed at files the packages never contained (`@snoopui/cli/src/cli/*`, `@snoopui/adapter-vite/src/*`). Importing them already failed, so nothing that worked changes. The CLI description no longer lists a `check` command.
- cfdf8f4: The npm homepage link points to https://snoopui.vercel.app.
- Updated dependencies [3793a40]
- Updated dependencies [b912d5b]
- Updated dependencies [ede222b]
- Updated dependencies [cfdf8f4]
- Updated dependencies [32d2e24]
- Updated dependencies [4ba19e9]
- Updated dependencies [b35ed0a]
- Updated dependencies [30ed475]
- Updated dependencies [f242e33]
  - @snoopui/core@0.6.4

## 0.6.3

### Patch Changes

- 2024a44: `snoop init` now detects the project before changing anything and prints a setup plan: framework (Vite + React, Next.js App Router or Pages Router, TanStack Start, React Router framework mode, Remix, Create React App, monorepo root), package manager, React, TypeScript, Tailwind, test runner, and which Snoop pieces are already wired. Steps marked `[snoop]` (create `snoop.config.ts`, add the Next.js layout agent tag) are applied only after you confirm, or with `--yes`; steps marked `[you]` (Vite plugin, `next.config`, `instrumentation.ts`) are shown as code to add. `--dry-run` prints the plan only. Without a terminal and without `--yes`, `init` now changes nothing, so scripts that relied on the old behaviour need `--yes`. An existing `snoop.config.ts` is reported as done instead of failing the command. Unsupported frameworks get a plain explanation and no changes; at a monorepo root, `init` lists the app packages to run it in.
- Updated dependencies [bbb2c57]
  - @snoopui/core@0.6.3

## 0.6.2

### Patch Changes

- 2eff147: Smaller install. The published packages no longer include sourcemaps; `@snoopui/core` shares code between its entry points instead of duplicating the scanner and server in each one; and `@snoopui/adapter-vite` ships axe-core's minified browser build as `dist/axe.min.js`, read only when the dashboard requests it, instead of inlining the full build into `vite.js`. Unpacked size across the seven packages drops from about 6.7 MB to 1.3 MB, with no behaviour change.
- Updated dependencies [fafa03a]
- Updated dependencies [cd4e6ad]
- Updated dependencies [2eff147]
  - @snoopui/core@0.6.2

## 0.6.1

### Patch Changes

- 9efe622: Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports count toward the usage map and dead-code detection. The Vite adapter passes string-keyed `resolve.alias` entries to the scanner. The Next adapter now loads `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults, so Next projects honor include/exclude, tokens, sweep and editor settings that were previously ignored, and `loadConfig` accepts `defaults` and `skipFile`. The `/ui/usage` page is reworked with compact rows, counts, expandable details, search, sort, and inferred-reason labels. The bundle-size gate and quickstart e2e now measure published artefacts.
- 9bf1e4f: Alias resolution follows package `extends` (such as `@tsconfig/next/tsconfig.json`) from `node_modules` and keeps `#`-prefixed aliases, stripping only a trailing `?query` or `#hash`. Instance stepping uses one ordering in the agent and dashboard, and call sites sort by code unit instead of locale. A route sweep no longer overwrites a result when several routes redirect to the same final route, lists the redirects, and shows the 10 s per-route timeout. A token used only inside another token's definition is no longer reported as unused. The Vite adapter now serves axe-core's browser build, so accessibility results reach the dashboard.
- 1474ad3: The dashboard no longer sticks on "Reading element styles…", "Waiting for the app to connect", or an empty component list. API requests time out with a plain message, the agent answers a selection with no rendered element using a new additive `detail-missing` message, element styles are sent before axe-core results, a failed axe-core load is not retried on every selection, WebSocket reconnects back off, a connection hint with Retry appears after a few seconds, the Explorer shows a scanning state until the first scan finishes, and Usage tab counts follow the search filter.
- Updated dependencies [9efe622]
- Updated dependencies [9bf1e4f]
- Updated dependencies [1474ad3]
  - @snoopui/core@0.6.1

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.1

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

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [b83d17d]
  - @snoopui/core@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.1.0
