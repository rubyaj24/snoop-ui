---
'snoop-ui': patch
'@snoopui/adapter-next': patch
'@snoopui/adapter-vite': patch
'@snoopui/cli': patch
'@snoopui/core': patch
'@snoopui/runtime': patch
'@snoopui/unplugin': patch
---

Alias resolution follows package `extends` (such as `@tsconfig/next/tsconfig.json`) from `node_modules` and keeps `#`-prefixed aliases, stripping only a trailing `?query` or `#hash`. Instance stepping uses one ordering in the agent and dashboard, and call sites sort by code unit instead of locale. A route sweep no longer overwrites a result when several routes redirect to the same final route, lists the redirects, and shows the 10 s per-route timeout. A token used only inside another token's definition is no longer reported as unused. The Vite adapter now serves axe-core's browser build, so accessibility results reach the dashboard.
