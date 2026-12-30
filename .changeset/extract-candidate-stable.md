---
'@snoopui/core': patch
---

`component/extract-candidate`: changing its thresholds no longer changes `manifest.json` (the scanner records blocks against fixed floors of 6 elements, or 5 text nodes on a page, and the rule applies your thresholds). Fingerprints now include the owning component, so adding an identical block in another component of the same file no longer shifts existing fingerprints; fingerprints from earlier versions do not match. The rule reports at most 50 findings across the project, as well as five per file.
