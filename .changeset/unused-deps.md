---
'@snoopui/core': patch
'@snoopui/adapter-vite': patch
---

Smaller installs: `@snoopui/adapter-vite` no longer depends on `@snoopui/unplugin`, and `@snoopui/core` no longer depends on `react-docgen-typescript`, `cac` or `postcss-value-parser`. None of them was imported.
