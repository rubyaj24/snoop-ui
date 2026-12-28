---
'@snoopui/core': patch
'@snoopui/runtime': patch
'@snoopui/adapter-vite': patch
'@snoopui/adapter-next': patch
---

The dashboard now controls only its own preview. Relay messages carry an optional `frame` id taken from the preview iframe's name, so the same app open in another tab (for example through **Open app**) no longer turns on Inspect or Isolate, follows the selection, or mixes its measurements into the Inspector and route findings. Older agents and dashboards without frames keep working. Isolate turns off when you switch to Canvas, Inspect shows a notice in App mode and reads **Inspect (paused)** during a route sweep, and the Box model and Skeleton toggles moved into the Inspector sections they control.

The header no longer shows "Connected" and "App connected" while everything works. It shows "Offline, retrying" only when live updates from the dev server stop; a preview that has not connected is still explained in the workspace.
