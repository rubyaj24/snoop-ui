---
'@snoopui/core': patch
'snoop-ui': patch
---

Add the `writeback` config key (off by default, not active yet) and the building blocks for source write-back: a pure edit planner that locates an element from its `data-snoop-src` value and splices an existing literal `className` or static `style` value, a line diff, SHA-256 stale-file hashing, and the `.snoop/writes/` undo journal with its JSON Schema. Nothing writes to your source in this release.
