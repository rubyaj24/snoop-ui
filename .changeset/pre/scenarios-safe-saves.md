---
'snoop-ui': patch
---

Saved scenarios are safer to save. Quick repeated clicks on Save are queued, two dashboard pages saving at once keep both scenarios, and a scenarios file that cannot be read shows why with a **Move aside and start fresh** button that keeps the old file as `<name>.invalid-<n>.json`. The endpoint now needs an `If-Match` revision on saves (428 without it, 412 when the file changed). Compare states tiles fit their content in a 2 by 2 grid, and Scenarios has its own tab with a saved count. Removing saved scenarios also needs the `If-Match` revision and keeps a file that cannot be read. Snoop refuses to write through a symlinked `.snoop/scenarios`.
