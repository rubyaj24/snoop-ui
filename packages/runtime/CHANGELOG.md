# @snoopui/runtime

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

## 0.5.0

No changes in this release.

## 0.4.2

No changes in this release.

## 0.4.1

No changes in this release.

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

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.
