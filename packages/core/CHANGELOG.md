# @snoopui/core

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

- Resolve `tsconfig`/`jsconfig` `paths` and `baseUrl` imports (with relative `extends`) in the scanner, so alias imports such as `@/components/Card` count toward the usage map and dead-code detection.

- `loadConfig` accepts `defaults` (applied under the user config) and `skipFile`, so adapters can keep their own scan defaults.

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
