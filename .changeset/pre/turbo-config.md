---
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

Fix `snoop.config.ts` being ignored under `next dev --turbo` when `snoop-ui` is linked from a workspace. Turbopack bundled the Snoop server there, and the config loader failed with "Cannot find module as expression is too dynamic". The server entry now loads through a native `import()` that bundlers skip.
