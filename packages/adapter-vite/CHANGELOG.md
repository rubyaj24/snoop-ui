# @snoopui/adapter-vite

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

- Rework the `/ui/usage` page with compact rows, counts, expandable details, search, sort, and inferred-reason labels.
- Pass string-keyed Vite `resolve.alias` entries to the scanner so aliased imports resolve.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0
  - @snoopui/runtime@0.6.0
  - @snoopui/unplugin@0.6.0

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
  - @snoopui/runtime@0.5.0
  - @snoopui/unplugin@0.5.0

## 0.4.2

### Patch Changes

- Polish 0.6 dashboard UI (Cascade, Impact, Diff views)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle
- Updated dependencies
  - @snoopui/core@0.4.2
  - @snoopui/runtime@0.4.2
  - @snoopui/unplugin@0.4.2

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
  - @snoopui/runtime@0.4.1
  - @snoopui/unplugin@0.4.1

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

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0
  - @snoopui/runtime@0.4.0
  - @snoopui/unplugin@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0
  - @snoopui/runtime@0.3.0
  - @snoopui/unplugin@0.3.0

## 0.2.0

### Patch Changes

- 4fe52c2: Pass the Vite dev server's actual host and port to the Snoop middleware so the
  DNS rebinding check accepts requests when Vite runs on a non-default port.
- Updated dependencies [b83d17d]
  - @snoopui/core@0.2.0
  - @snoopui/runtime@0.2.0
  - @snoopui/unplugin@0.2.0

## 0.1.0

### Minor Changes

- "Add Next.js adapter (@snoopui/adapter-next) with Webpack loader tagging, /ui rewrites, and instrumentation hook"

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.1.0
  - @snoopui/runtime@0.1.0-beta.26
