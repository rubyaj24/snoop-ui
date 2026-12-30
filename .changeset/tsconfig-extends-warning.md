---
'@snoopui/core': patch
---

The scan warns when a tsconfig `extends` points at no file (for example a shared config package that is not installed). Path aliases defined there were silently ignored, so imports through them did not resolve and components could look unused. The warning is a `tsconfig/extends` entry in the manifest `errors` array.
