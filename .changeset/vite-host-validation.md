---
'@snoopui/adapter-vite': patch
---

Pass the Vite dev server's actual host and port to the Snoop middleware so the
DNS rebinding check accepts requests when Vite runs on a non-default port.
