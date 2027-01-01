---
'snoop-ui': patch
'@snoopui/adapter-next': patch
---

Start the Snoop server on Next 15.0 Turbopack, where native `import()` is unavailable in the instrumentation chunk, and report a plain-language error when the server cannot start.
