---
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

A wrapper or fixture path in `snoop.config.ts` that does not resolve no longer breaks the whole Next.js canvas. Snoop skips that module at generation time and the Providers panel shows the wrapper as Failed with the reason, as on Vite.
