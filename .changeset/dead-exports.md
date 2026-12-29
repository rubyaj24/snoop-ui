---
'@snoopui/cli': patch
'@snoopui/adapter-vite': patch
---

Remove `exports` entries that pointed at files the packages never contained (`@snoopui/cli/src/cli/*`, `@snoopui/adapter-vite/src/*`). Importing them already failed, so nothing that worked changes. The CLI description no longer lists a `check` command.
