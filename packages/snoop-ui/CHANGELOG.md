# snoop-ui

## 0.6.5

### Patch Changes

- cbad903: `next dev --turbo` now adds source tags on Next.js 15.0 to 15.2. Those versions read Turbopack settings from `experimental.turbo`, which `withSnoop()` now uses there (keeping your own settings), and Next 15.3 and later keep the top-level `turbopack` key. The supported range stays `^15.0.0 || ^16.0.0`, and CI now tests Next 15.0, 15.5 and 16. A new [Supported versions](https://github.com/rubyaj24/snoop-ui/blob/master/docs/supported-versions.md) page lists what CI tests.
- Updated dependencies [cbad903]
  - @snoopui/adapter-next@0.6.5
  - @snoopui/adapter-vite@0.6.5
  - @snoopui/cli@0.6.5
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
- Updated dependencies [94ead41]
- Updated dependencies [4ba19e9]
- Updated dependencies [b35ed0a]
- Updated dependencies [30ed475]
- Updated dependencies [f242e33]
  - @snoopui/core@0.6.4
  - @snoopui/adapter-vite@0.6.4
  - @snoopui/adapter-next@0.6.4
  - @snoopui/cli@0.6.4

## 0.6.3

### Patch Changes

- bbb2c57: Fix `a11y/contrast` and `a11y/axe`, which never reported: the dashboard now posts the selected element's detail to `POST /__snoop/measured` and Quality shows their findings for the selection. `a11y/contrast` uses 3:1 for large text, skips transparent or translucent backgrounds and colours it cannot parse, and blends translucent text. `token/overridden` now reports a scoped selector that redefines a root design token (theme selectors excluded) instead of duplicating `token/hardcoded-match`. The Diff page lists JSX changes instead of `[object Object]`. Next.js: production builds replace the Snoop imports with an inline no-op so nothing is bundled or traced, dev keeps the Snoop server external, and Turbopack dev no longer fails when `@babel/preset-typescript` is not installed. `ws` is bumped to 8.23.4.
- 2024a44: `snoop init` now detects the project before changing anything and prints a setup plan: framework (Vite + React, Next.js App Router or Pages Router, TanStack Start, React Router framework mode, Remix, Create React App, monorepo root), package manager, React, TypeScript, Tailwind, test runner, and which Snoop pieces are already wired. Steps marked `[snoop]` (create `snoop.config.ts`, add the Next.js layout agent tag) are applied only after you confirm, or with `--yes`; steps marked `[you]` (Vite plugin, `next.config`, `instrumentation.ts`) are shown as code to add. `--dry-run` prints the plan only. Without a terminal and without `--yes`, `init` now changes nothing, so scripts that relied on the old behaviour need `--yes`. An existing `snoop.config.ts` is reported as done instead of failing the command. Unsupported frameworks get a plain explanation and no changes; at a monorepo root, `init` lists the app packages to run it in.
- Updated dependencies [bbb2c57]
- Updated dependencies [2024a44]
  - @snoopui/core@0.6.3
  - @snoopui/adapter-vite@0.6.3
  - @snoopui/adapter-next@0.6.3
  - @snoopui/cli@0.6.3

## 0.6.2

### Patch Changes

- Updated dependencies [386a782]
- Updated dependencies [fafa03a]
- Updated dependencies [84b666d]
- Updated dependencies [cd4e6ad]
- Updated dependencies [2eff147]
- Updated dependencies [08ef297]
  - @snoopui/adapter-vite@0.6.2
  - @snoopui/core@0.6.2
  - @snoopui/adapter-next@0.6.2
  - @snoopui/cli@0.6.2

## 0.6.1

### Patch Changes

- 9efe622: Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports count toward the usage map and dead-code detection. The Vite adapter passes string-keyed `resolve.alias` entries to the scanner. The Next adapter now loads `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults, so Next projects honor include/exclude, tokens, sweep and editor settings that were previously ignored, and `loadConfig` accepts `defaults` and `skipFile`. The `/ui/usage` page is reworked with compact rows, counts, expandable details, search, sort, and inferred-reason labels. The bundle-size gate and quickstart e2e now measure published artefacts.
- 9bf1e4f: Alias resolution follows package `extends` (such as `@tsconfig/next/tsconfig.json`) from `node_modules` and keeps `#`-prefixed aliases, stripping only a trailing `?query` or `#hash`. Instance stepping uses one ordering in the agent and dashboard, and call sites sort by code unit instead of locale. A route sweep no longer overwrites a result when several routes redirect to the same final route, lists the redirects, and shows the 10 s per-route timeout. A token used only inside another token's definition is no longer reported as unused. The Vite adapter now serves axe-core's browser build, so accessibility results reach the dashboard.
- 1474ad3: The dashboard no longer sticks on "Reading element styles…", "Waiting for the app to connect", or an empty component list. API requests time out with a plain message, the agent answers a selection with no rendered element using a new additive `detail-missing` message, element styles are sent before axe-core results, a failed axe-core load is not retried on every selection, WebSocket reconnects back off, a connection hint with Retry appears after a few seconds, the Explorer shows a scanning state until the first scan finishes, and Usage tab counts follow the search filter.
- Updated dependencies [9efe622]
- Updated dependencies [9bf1e4f]
- Updated dependencies [1474ad3]
  - @snoopui/adapter-next@0.6.1
  - @snoopui/adapter-vite@0.6.1
  - @snoopui/cli@0.6.1
  - @snoopui/core@0.6.1

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0
  - @snoopui/cli@0.6.0
  - @snoopui/adapter-vite@0.6.0
  - @snoopui/adapter-next@0.6.0

## 0.5.0

### Minor Changes

- Release 0.5: Cascade, Impact, Diff dashboard UI (0.6 features)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.5.0
  - @snoopui/adapter-vite@0.5.0
  - @snoopui/adapter-next@0.5.0
  - @snoopui/cli@0.5.0

## 0.4.2

### Patch Changes

- Polish 0.6 dashboard UI (Cascade, Impact, Diff views)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle
- Updated dependencies
  - @snoopui/core@0.4.2
  - @snoopui/adapter-vite@0.4.2
  - @snoopui/adapter-next@0.4.2
  - @snoopui/cli@0.4.2

## 0.4.1

### Patch Changes

- Fix build errors in 0.6 dashboard UI (Cascade, Impact, Diff views)
  - Remove duplicate variable declarations in diff-page.tsx
  - Add missing isDiffPath export in usage.ts
  - Fix formatLocation import in cascade-view.tsx
  - Inline formatDiffMarkdown to avoid server-only import in client bundle
  - Add schema and scan/diff subpath exports to core package.json
- Updated dependencies
  - @snoopui/core@0.4.1
  - @snoopui/adapter-vite@0.4.1
  - @snoopui/adapter-next@0.4.1
  - @snoopui/cli@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0
  - @snoopui/adapter-vite@0.4.0
  - @snoopui/cli@0.4.0
  - @snoopui/adapter-next@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0
  - @snoopui/adapter-next@0.3.0
  - @snoopui/adapter-vite@0.3.0
  - @snoopui/cli@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [b83d17d]
- Updated dependencies [4fe52c2]
  - @snoopui/core@0.2.0
  - @snoopui/adapter-vite@0.2.0
  - @snoopui/adapter-next@0.2.0
  - @snoopui/cli@0.2.0

## 0.1.2

### Patch Changes

- 8720cdc: Add the `snoop-ui/next` export for Next.js App Router. The adapter supports
  Next `^15.0.0 || ^16.0.0` on both webpack and Turbopack, starts the Snoop
  dashboard and WebSocket server from `instrumentation.ts` on
  `http://127.0.0.1:4123`, and serves the dashboard at `/ui`. The tagging loader
  runs only in development, and the production build contains no Snoop tags or
  agent URL. Next 14 is dropped.
- Updated dependencies [8720cdc]
  - @snoopui/adapter-next@0.1.2

## 0.1.0

### Minor Changes

- "Add Next.js adapter (@snoopui/adapter-next) with Webpack loader tagging, /ui rewrites, and instrumentation hook"

### Patch Changes

- Updated dependencies
  - @snoopui/adapter-vite@0.1.0
  - @snoopui/core@0.1.0
  - @snoopui/cli@0.1.0
