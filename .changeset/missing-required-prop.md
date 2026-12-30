---
'@snoopui/core': patch
---

`prop/missing-required` now checks JSX call sites. It used to match CSS Module class names against component names and report every required prop of a matching component, and it never looked at how components were called. It now reports `<Card>` calls that omit a required prop (non-optional, no default; JSX children count as `children`), at the call site, and skips calls that spread props. The manifest's `usageSites` gain `props` and `spread` (defaults keep older manifests valid), and the scanner cache moves to `scanner.v6.json`.
