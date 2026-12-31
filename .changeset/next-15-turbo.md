---
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

`next dev --turbo` now adds source tags on Next.js 15.0 to 15.2. Those versions read Turbopack settings from `experimental.turbo`, which `withSnoop()` now uses there (keeping your own settings), and Next 15.3 and later keep the top-level `turbopack` key. The supported range stays `^15.0.0 || ^16.0.0`, and CI now tests Next 15.0, 15.5 and 16. A new [Supported versions](https://github.com/rubyaj24/snoop-ui/blob/master/docs/supported-versions.md) page lists what CI tests.
