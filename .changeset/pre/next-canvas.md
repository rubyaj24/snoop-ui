---
'@snoopui/adapter-next': minor
'@snoopui/cli': minor
'@snoopui/core': minor
'@snoopui/adapter-vite': minor
'snoop-ui': minor
---

Isolated canvas for Next.js. `snoop init` offers to add a dev-only route, `app/snoop-canvas/page.snoop.tsx`, and the dashboard's Canvas tab then renders the selected component on its own, compiled by Next with your config, CSS and root layout. The file is a page only in `next dev` (`withSnoop()` adds the `.snoop.tsx` page extension there); `next build` ignores it, and `snoop-ui/next/canvas` is a stub outside dev. Generated files stay under `.snoop/next-canvas/`. Client components render with placeholder props; Next.js route files and server-only components open in the App view, with the reason shown. `*.snoop.tsx` files are excluded from scans by default.

Also fixed: in development, `withSnoop()` passed Snoop's options instead of Next's (`dev`, `isServer`, …) to your own `webpack` hook.
