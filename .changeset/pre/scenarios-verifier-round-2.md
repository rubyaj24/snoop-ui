---
'@snoopui/adapter-vite': patch
'snoop-ui': patch
---

Compare states and Preview one no longer report required props as missing when fixtures, defaults or overrides supply them. Saved scenarios check for symbolic links before touching any file, refuse symlinked or folder targets, and keep a scenario another tab changed instead of overwriting it.
