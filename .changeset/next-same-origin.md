---
'@snoopui/adapter-next': minor
'@snoopui/cli': minor
'@snoopui/core': minor
'snoop-ui': minor
---

Next.js dashboard on the app origin. In `next dev`, `withSnoop()` proxies `/ui` and `/__snoop/*` (HTTP and WebSocket) to the Snoop server, so the dashboard opens at `http://localhost:3000/ui` and shares an origin with the preview iframe. The agent script tag is now `/__snoop/agent.js` and the agent finds the server from its own URL, so `SNOOP_PORT` no longer needs a layout edit. The proxy applies only to `localhost` and `127.0.0.1` hosts and is absent from production builds. Next's `basePath` is respected; with `trailingSlash: true` set `skipTrailingSlashRedirect: true`. The previous `http://127.0.0.1:4123/ui` address keeps working.
