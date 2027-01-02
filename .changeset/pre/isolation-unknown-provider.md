---
'@snoopui/core': patch
'snoop-ui': patch
---

A list-valued `providers` override in `isolation.components` that names a provider missing from `isolation.providers` now logs a warning and shows an "Unknown provider" card in the Providers panel. Both name the unknown provider and list the known names. Before, the override silently produced an empty wrapper chain.
