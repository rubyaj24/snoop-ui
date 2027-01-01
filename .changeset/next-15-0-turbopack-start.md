---
'snoop-ui': patch
'@snoopui/adapter-next': patch
---

Start the Snoop server on Next 15.0 Turbopack, where native `import()` is unavailable in the instrumentation chunk and the bundled module's own URL is not its real location. Snoop now finds its server entry by resolving `snoop-ui` or `@snoopui/adapter-next` from the app directory, and reports a plain-language error when the server cannot start.
