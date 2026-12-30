---
'@snoopui/adapter-next': patch
'snoop-ui': patch
---

Fix `next build` on Next.js 16. Next 16 builds with Turbopack by default and refused the config `withSnoop()` returned in production (a webpack hook and no Turbopack config). Production now also sets `turbopack.resolveAlias`, which replaces `snoop-ui/next` and `@snoopui/adapter-next` with a no-op module, so Turbopack production builds (Next 16, or `next build --turbopack` on Next 15) bundle and trace nothing from Snoop, even without the `NODE_ENV` guard in `instrumentation.ts`. Your own `turbopack` settings are kept.
