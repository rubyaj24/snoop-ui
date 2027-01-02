# @snoopui/adapter-next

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

- 21f8ad6: Start the Snoop server on Next 15.0 Turbopack, where native `import()` is unavailable in the instrumentation chunk and the bundled module's own URL is not its real location. Snoop now finds its server entry by resolving `snoop-ui` or `@snoopui/adapter-next` from the app directory, and reports a plain-language error when the server cannot start.
- 519efd6: A wrapper or fixture path in `snoop.config.ts` that does not resolve no longer breaks the whole Next.js canvas. Snoop skips that module at generation time and the Providers panel shows the wrapper as Failed with the reason, as on Vite.
- a5a2228: Warn once when `next dev` runs from a folder that does not depend on snoop-ui (for example `next dev examples/demo-next` from the repo root). Snoop reads `snoop.config.ts` from that folder, so the config was silently ignored.
- 6474f55: When Next starts from the wrong folder and Snoop cannot find its server, the error now says so and tells you to run Next from the app directory, instead of listing only a project-relative path.
- 7400a3d: Fix the States tab. Forcing `:hover`, `:focus`, `:active`, `:focus-visible` and `:focus-within` now changes the element's computed style (the agent mirrors those rules onto an attribute selector), including in the Next.js agent, which ignored the command before. Checked boxes stay checked while the preview re-measures, Detected Variants and Element Classes show the element's real classes, and the responsive width now survives switching between Canvas and App and can exceed the pane (it scrolls).

  Forced pseudo-states now also cover natively nested rules (Tailwind v4 `hover:` utilities) and follow CSS changes while a state is forced. Detected Variants no longer lists Tailwind `size-4` or `color-*` classes.

- 8696f77: Fix `snoop.config.ts` being ignored under `next dev --turbo` when `snoop-ui` is linked from a workspace. Turbopack bundled the Snoop server there, and the config loader failed with "Cannot find module as expression is too dynamic". The server entry now loads through a native `import()` that bundlers skip.
- Updated dependencies [7975c7b]
- Updated dependencies [3447efd]
- Updated dependencies [3f37b22]
- Updated dependencies [c2e25a3]
- Updated dependencies [a43630d]
- Updated dependencies [d778934]
- Updated dependencies [67347ff]
- Updated dependencies [64c3677]
- Updated dependencies [a2292c8]
- Updated dependencies [a87b757]
- Updated dependencies [7400a3d]
- Updated dependencies [288e05f]
  - @snoopui/core@0.7.0-alpha.0
  - @snoopui/adapter-vite@0.7.0-alpha.0

## 0.6.5

### Patch Changes

- cbad903: `next dev --turbo` now adds source tags on Next.js 15.0 to 15.2. Those versions read Turbopack settings from `experimental.turbo`, which `withSnoop()` now uses there (keeping your own settings), and Next 15.3 and later keep the top-level `turbopack` key. The supported range stays `^15.0.0 || ^16.0.0`, and CI now tests Next 15.0, 15.5 and 16. A new [Supported versions](https://github.com/rubyaj24/snoop-ui/blob/master/docs/supported-versions.md) page lists what CI tests.
- @snoopui/adapter-vite@0.6.5
  - @snoopui/core@0.6.5

## 0.6.4

### Patch Changes

- b912d5b: `a11y/axe` now works with Next.js. The Next Snoop server serves axe-core at `/__snoop/axe-core.js` (with the same origin checks as the agent script), and the Next agent loads it after sending the selected element's styles, as the Vite agent does. Enable the rule with `'a11y/axe': 'warning'`.
- cfdf8f4: The npm homepage link points to https://snoopui.vercel.app.
- 94ead41: Fix `next build` on Next.js 16. Next 16 builds with Turbopack by default and refused the config `withSnoop()` returned in production (a webpack hook and no Turbopack config). Production now also sets `turbopack.resolveAlias`, which replaces `snoop-ui/next` and `@snoopui/adapter-next` with a no-op module, so Turbopack production builds (Next 16, or `next build --turbopack` on Next 15) bundle and trace nothing from Snoop, even without the `NODE_ENV` guard in `instrumentation.ts`. Your own `turbopack` settings are kept.
- Updated dependencies [3793a40]
- Updated dependencies [b912d5b]
- Updated dependencies [831efbd]
- Updated dependencies [32fe9d9]
- Updated dependencies [ede222b]
- Updated dependencies [cfdf8f4]
- Updated dependencies [32d2e24]
- Updated dependencies [4ba19e9]
- Updated dependencies [b35ed0a]
- Updated dependencies [30ed475]
- Updated dependencies [f242e33]
  - @snoopui/core@0.6.4
  - @snoopui/adapter-vite@0.6.4

## 0.6.3

### Patch Changes

- bbb2c57: Fix `a11y/contrast` and `a11y/axe`, which never reported: the dashboard now posts the selected element's detail to `POST /__snoop/measured` and Quality shows their findings for the selection. `a11y/contrast` uses 3:1 for large text, skips transparent or translucent backgrounds and colours it cannot parse, and blends translucent text. `token/overridden` now reports a scoped selector that redefines a root design token (theme selectors excluded) instead of duplicating `token/hardcoded-match`. The Diff page lists JSX changes instead of `[object Object]`. Next.js: production builds replace the Snoop imports with an inline no-op so nothing is bundled or traced, dev keeps the Snoop server external, and Turbopack dev no longer fails when `@babel/preset-typescript` is not installed. `ws` is bumped to 8.23.4.
- Updated dependencies [bbb2c57]
  - @snoopui/core@0.6.3
  - @snoopui/adapter-vite@0.6.3

## 0.6.2

### Patch Changes

- fafa03a: The dashboard now controls only its own preview. Relay messages carry an optional `frame` id taken from the preview iframe's name, so the same app open in another tab (for example through **Open app**) no longer turns on Inspect or Isolate, follows the selection, or mixes its measurements into the Inspector and route findings. Older agents and dashboards without frames keep working. Isolate turns off when you switch to Canvas, Inspect shows a notice in App mode and reads **Inspect (paused)** during a route sweep, and the Box model and Skeleton toggles moved into the Inspector sections they control.

  The header no longer shows "Connected" and "App connected" while everything works. It shows "Offline, retrying" only when live updates from the dev server stop; a preview that has not connected is still explained in the workspace.

- 2eff147: Smaller install. The published packages no longer include sourcemaps; `@snoopui/core` shares code between its entry points instead of duplicating the scanner and server in each one; and `@snoopui/adapter-vite` ships axe-core's minified browser build as `dist/axe.min.js`, read only when the dashboard requests it, instead of inlining the full build into `vite.js`. Unpacked size across the seven packages drops from about 6.7 MB to 1.3 MB, with no behaviour change.
- Updated dependencies [386a782]
- Updated dependencies [fafa03a]
- Updated dependencies [84b666d]
- Updated dependencies [cd4e6ad]
- Updated dependencies [2eff147]
- Updated dependencies [08ef297]
  - @snoopui/adapter-vite@0.6.2
  - @snoopui/core@0.6.2

## 0.6.1

### Patch Changes

- 9efe622: Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports count toward the usage map and dead-code detection. The Vite adapter passes string-keyed `resolve.alias` entries to the scanner. The Next adapter now loads `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults, so Next projects honor include/exclude, tokens, sweep and editor settings that were previously ignored, and `loadConfig` accepts `defaults` and `skipFile`. The `/ui/usage` page is reworked with compact rows, counts, expandable details, search, sort, and inferred-reason labels. The bundle-size gate and quickstart e2e now measure published artefacts.
- 9bf1e4f: Alias resolution follows package `extends` (such as `@tsconfig/next/tsconfig.json`) from `node_modules` and keeps `#`-prefixed aliases, stripping only a trailing `?query` or `#hash`. Instance stepping uses one ordering in the agent and dashboard, and call sites sort by code unit instead of locale. A route sweep no longer overwrites a result when several routes redirect to the same final route, lists the redirects, and shows the 10 s per-route timeout. A token used only inside another token's definition is no longer reported as unused. The Vite adapter now serves axe-core's browser build, so accessibility results reach the dashboard.
- 1474ad3: The dashboard no longer sticks on "Reading element styles…", "Waiting for the app to connect", or an empty component list. API requests time out with a plain message, the agent answers a selection with no rendered element using a new additive `detail-missing` message, element styles are sent before axe-core results, a failed axe-core load is not retried on every selection, WebSocket reconnects back off, a connection hint with Retry appears after a few seconds, the Explorer shows a scanning state until the first scan finishes, and Usage tab counts follow the search filter.
- Updated dependencies [9efe622]
- Updated dependencies [9bf1e4f]
- Updated dependencies [1474ad3]
  - @snoopui/adapter-vite@0.6.1
  - @snoopui/core@0.6.1

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0
  - @snoopui/adapter-vite@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.5.0
  - @snoopui/adapter-vite@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.2
  - @snoopui/adapter-vite@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.1
  - @snoopui/adapter-vite@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0
  - @snoopui/adapter-vite@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0
  - @snoopui/adapter-vite@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [b83d17d]
- Updated dependencies [4fe52c2]
  - @snoopui/core@0.2.0
  - @snoopui/adapter-vite@0.2.0

## 0.1.2

### Patch Changes

- 8720cdc: Add the `snoop-ui/next` export for Next.js App Router. The adapter supports
  Next `^15.0.0 || ^16.0.0` on both webpack and Turbopack, starts the Snoop
  dashboard and WebSocket server from `instrumentation.ts` on
  `http://127.0.0.1:4123`, and serves the dashboard at `/ui`. The tagging loader
  runs only in development, and the production build contains no Snoop tags or
  agent URL. Next 14 is dropped.
