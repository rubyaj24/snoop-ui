# @snoopui/core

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
