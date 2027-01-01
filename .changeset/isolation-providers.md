---
'@snoopui/core': minor
'@snoopui/adapter-vite': minor
'@snoopui/adapter-next': minor
'snoop-ui': minor
---

Add `isolation.providers`, per-component overrides and fixtures to `snoop.config.ts`. The scanner now detects provider and context needs (EXTRACTED or INFERRED) and isolation limitations per component, and `/__snoop/isolation` serves the resolved report. The reserved `providers` option is replaced by `isolation`.
