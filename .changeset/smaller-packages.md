---
'@snoopui/core': patch
'@snoopui/adapter-vite': patch
'@snoopui/adapter-next': patch
'@snoopui/runtime': patch
'@snoopui/cli': patch
'@snoopui/unplugin': patch
---

Smaller install. The published packages no longer include sourcemaps; `@snoopui/core` shares code between its entry points instead of duplicating the scanner and server in each one; and `@snoopui/adapter-vite` ships axe-core's minified browser build as `dist/axe.min.js`, read only when the dashboard requests it, instead of inlining the full build into `vite.js`. Unpacked size across the seven packages drops from about 6.7 MB to 1.3 MB, with no behaviour change.
