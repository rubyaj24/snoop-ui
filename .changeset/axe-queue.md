---
'@snoopui/runtime': patch
'@snoopui/adapter-vite': patch
---

`a11y/axe` results are no longer lost when you change the selection quickly. axe-core allows one run at a time, and a new selection made while a run was still going failed silently. Runs are now queued, and runs for selections that were already replaced are skipped.
