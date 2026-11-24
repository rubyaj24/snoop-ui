---
'@snoopui/core': minor
---

Ship the `layout/proximity` and `style/redundant-rules` diagnostics from the
published core package, honor per-rule severities from `snoop.config.ts`, and
validate relay payloads before they reach the dashboard or runtime agent. Add
`layoutProximity.px` to the config schema and generated JSON schema.
