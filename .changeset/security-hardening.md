---
'@snoopui/core': patch
'@snoopui/adapter-vite': patch
---

Security hardening. The WebSocket bridge refuses frames over 8 MB instead of buffering them; the canvas and axe-core Vite plugins are marked `apply: 'serve'` so they can never take part in a production build; the component test runner skips test file names that start with `-`, which the runner would read as an option; and editor links built in the Inspector URL-encode the file path, as the Usage map already did.
