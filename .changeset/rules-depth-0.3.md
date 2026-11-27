---
"@snoopui/core": minor
---

Add 11 new read-only rules (0.3 rules depth, pulled from v1):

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