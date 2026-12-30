---
'@snoopui/core': patch
'@snoopui/runtime': patch
'@snoopui/adapter-vite': patch
---

`render/error` now reports. It never fired before: the rule looked for a tag name that measurements never carry. It now reports an error boundary fallback marked with `data-snoop-error-boundary="true"` (render it on your boundary's fallback element; React gives no DOM signal for a caught error, and Snoop does not read React internals). The agent no longer marks elements from window `error` events, which would have reported failed images as render errors.
