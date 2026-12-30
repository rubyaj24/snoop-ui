---
'@snoopui/core': patch
'@snoopui/runtime': patch
---

Package metadata matches what ships. `@snoopui/core` builds `scanner/containment.js` and `styles/provenance.js`, which it already exported but never shipped, and drops the `exports` entries for `schema/*`, `scan/diff.js`, `styles/selector.js` and `rules/*`, whose files were never built either. `@snoopui/runtime` no longer declares type files it does not ship.
