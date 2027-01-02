---
'snoop-ui': patch
'@snoopui/adapter-next': patch
---

Warn once when `next dev` runs from a folder that does not depend on snoop-ui (for example `next dev examples/demo-next` from the repo root). Snoop reads `snoop.config.ts` from that folder, so the config was silently ignored.
