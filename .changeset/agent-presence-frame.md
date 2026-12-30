---
'@snoopui/core': patch
'@snoopui/adapter-vite': patch
---

The dashboard no longer says the app is connected because some other agent connected, such as another browser tab with the app open or another dashboard's preview. It now shows connected only once its own preview's agent is ready, and the bridge tells each dashboard when its own preview disconnects, even while other agents stay open.
