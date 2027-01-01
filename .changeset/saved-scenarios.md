---
'snoop-ui': minor
---

Saved scenarios. Above the isolated canvas, a scenario bar shows Default, one chip per saved scenario, and + Save current, which stores the current prop overrides under an optional name. The States tab has a Saved scenarios card to apply, rename and delete them. Scenarios are written to `.snoop/scenarios/<component>.json` (sorted keys, no timestamps, at most 30 per component and 256 KB) through a new local endpoint, `/__snoop/scenarios`, that needs the session token and same-origin requests. They apply on top of fixtures and story args. Nothing outside `.snoop/` is written.
