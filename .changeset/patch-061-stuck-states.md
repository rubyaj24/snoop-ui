---
'snoop-ui': patch
'@snoopui/adapter-next': patch
'@snoopui/adapter-vite': patch
'@snoopui/cli': patch
'@snoopui/core': patch
'@snoopui/runtime': patch
'@snoopui/unplugin': patch
---

The dashboard no longer sticks on "Reading element styles…", "Waiting for the app to connect", or an empty component list. API requests time out with a plain message, the agent answers a selection with no rendered element using a new additive `detail-missing` message, element styles are sent before axe-core results, a failed axe-core load is not retried on every selection, WebSocket reconnects back off, a connection hint with Retry appears after a few seconds, the Explorer shows a scanning state until the first scan finishes, and Usage tab counts follow the search filter.
