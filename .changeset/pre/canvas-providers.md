---
'@snoopui/core': minor
'@snoopui/adapter-vite': minor
'@snoopui/adapter-next': minor
'snoop-ui': minor
---

The isolated canvas now applies `isolation.providers` and fixtures in both adapters through one shared protocol. Wrappers nest in configured order, fixtures become default props (prop overrides win), and the canvas reports applied wrappers and load errors to the dashboard. The Vite and Next.js demos add theme and data contexts with wrappers in `snoop.config.ts`.
