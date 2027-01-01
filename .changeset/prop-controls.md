---
'@snoopui/core': minor
'@snoopui/adapter-vite': minor
'@snoopui/adapter-next': minor
'snoop-ui': minor
---

The Props tab has controls for every declared prop: text, number, On/Off, a select for literal unions, a JSON editor with validation for objects and arrays, a logged stub for functions, text for `ReactNode`, and a read-only reason for types that cannot be sent as JSON. Changes re-render the isolated canvas in place on Vite and Next.js through a validated `postMessage` channel. Props layer as defaults, then `isolation` fixtures, then overrides. A Variants card switches variant props read from literal unions (Extracted) or from class prefixes (Inferred). Overrides are a preview kept in dashboard memory: `N preview overrides · Source unchanged`, with a reset per prop and for all. The demos add PostCard fixtures so it renders in the canvas.
