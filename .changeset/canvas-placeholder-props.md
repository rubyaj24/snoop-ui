---
'@snoopui/adapter-vite': patch
---

The isolated canvas no longer renders components with required content as an empty box. The dashboard passes placeholder values for `children` and for required props with a plain JSON type (strings, React nodes, numbers, booleans, string-literal unions), based on the scanned props table, and the canvas notice lists which props were filled and which required props still need real values. Explorer rows show a compact issue count so component names are no longer cut to one letter, and hovering a row shows the full name and status.
