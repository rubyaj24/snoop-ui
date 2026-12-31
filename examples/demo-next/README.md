# demo-next

Next.js 15 App Router demo for the `snoop-ui/next` adapter. Use it to walk
through Snoop's features in the dashboard. Several files contain **intentional
bugs** that exist only to trigger Snoop rules. They are labelled `INTENTIONAL`
in code comments. Do not fix them.

## Start

From the repository root (build the packages first):

```bash
pnpm install
pnpm build
pnpm --filter snoop-demo-next dev          # app on http://localhost:3000
```

Open the dashboard at <http://127.0.0.1:4123/ui/> (the Snoop server starts from
`src/instrumentation.ts`; set `SNOOP_PORT` to change the port).

Component tests (shown in the dashboard's Tests tab):

```bash
pnpm exec vitest run --root examples/demo-next
```

## Not available on Next

- **Tailwind provenance.** This demo uses plain CSS, not Tailwind. Use `examples/demo-vite` for
  Tailwind v4.

## Config and aliases

The Next adapter reads `snoop.config.ts` (sweep routes, rule severities, tokens,
`include`/`exclude`, editor link). A config that fails to load prints one warning
and Snoop continues with its defaults. The pages import components through
`@/components/...`; the scanner resolves these from `tsconfig.json` `paths`, so
usage counts match relative imports.

## Walkthrough

Snoop Social is a small social app with the same components as `demo-vite`.
Routes: `/` (feed), `/u/[handle]` (profile, for example `/u/maya`) and
`/post/[id]` (post with replies, for example `/post/p1`).

| Open                                | Expect                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Sidebar catalog                     | Components such as `PostCard`, `Composer`, `Avatar`. Search, select, and see usage counts.           |
| Sidebar, Unused filter, `/ui/usage` | `OldShareButton` is exported but never rendered.                                                     |
| Canvas                              | Select `Card` or any component to render it in the dev-only `/snoop-canvas` route.                   |
| Route sweep                         | Visits `/`, `/u/maya` and `/post/p1`.                                                                |
| `/`                                 | `a11y/axe` (the post "more" button has no name), `a11y/contrast` (post time), `layout/proximity`.    |
| `/`, Translate post                 | Click it for `render/error`; the error boundary shows a fallback. `console/error` comes from Trends. |
| `/`, third post                     | `image/failed`: the image link is broken on purpose.                                                 |
| `/u/maya`                           | `prop/missing-required`: `Avatar` is rendered without `name`.                                        |
| Drawer, Tests tab                   | Vitest tests for `Button` and `Avatar`.                                                              |

### Rules that need no browser (found by the scan)

| Rule                          | Where                                                             |
| ----------------------------- | ----------------------------------------------------------------- |
| `token/hardcoded-match`       | `PostCard.module.css` (`.liked` uses `#3b82f6`)                   |
| `token/near-match`            | `PostCard.module.css` (`margin-top: 15.5px` vs `--space-4: 16px`) |
| `token/undefined-var`         | `PostCard.module.css` (`var(--color-brand-accent)`)               |
| `selector/leak`               | `*` and `a` rules in `src/app/globals.css`                        |
| `component/extract-candidate` | `TrendsPanel.tsx` (the same markup three times)                   |
| `prop/missing-required`       | `ProfileHeader.tsx`                                               |

### Rules that need live measurement

These appear after the page renders in the App inspector: `layout/proximity`,
`a11y/contrast`, `a11y/axe`, `image/failed`, `console/error`, `render/error`.
