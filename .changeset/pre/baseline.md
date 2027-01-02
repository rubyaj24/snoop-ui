---
'@snoopui/core': minor
'@snoopui/cli': minor
'@snoopui/adapter-vite': minor
'@snoopui/adapter-next': minor
'snoop-ui': minor
---

Baselines are applied. `snoop scan --update-baseline` records the current findings as known in `.snoop/baseline.json` (sorted, unique fingerprints, no timestamp, so it can be committed). Known findings are then hidden in the dashboard and the API, the header shows how many (`· 22 known`), and `snoop scan` prints how many findings are new and how many are known. A finding that is new or whose fingerprint changed is shown. The `baseline` option must be a `.json` file under `.snoop/`; other paths are rejected, so the baseline can never overwrite source files. An unreadable baseline hides nothing and logs a warning.
