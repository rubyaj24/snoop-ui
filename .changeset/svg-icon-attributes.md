---
'@snoopui/adapter-vite': patch
---

Dashboard icons render as designed. Their stroke attributes were written in React's camelCase (`strokeWidth`), which Preact passes to the DOM unchanged and SVG ignores, so every icon drew a 1px line with square ends. The preview's Refresh icon is also redrawn: its old path extended outside the 16×16 box and was clipped.

The Inspect, Isolate, Box model and Skeleton toggles show an icon for what each one does instead of a plain dot.
