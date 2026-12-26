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

- **Isolated Canvas.** `snoop-ui/next` reports `canvas: false`, so the dashboard
  disables Canvas mode and uses the whole-app (App) inspector. The canvas needs
  the Vite adapter; see `examples/demo-vite`.
- **axe findings (`a11y/axe`).** Served only by the Vite adapter. `a11y/contrast`
  still works.
- **Tailwind provenance.** This demo has no Tailwind, so Tailwind class names in
  the JSX are inert. Use `examples/demo-vite` for Tailwind v4.

## Config and aliases

The Next adapter reads `snoop.config.ts` (sweep routes, rule severities, tokens,
`include`/`exclude`, editor link). A config that fails to load prints one warning
and Snoop continues with its defaults. The pages import components through
`@/components/...`; the scanner resolves these from `tsconfig.json` `paths`, so
usage counts match relative imports.

## Walkthrough

Routes: `/`, `/components`, `/dashboard`, `/tokens`, `/extract`, `/rules`,
`/rules/layout`, `/rules/errors`, `/rules/a11y`, `/old-dashboard` (redirects to
`/dashboard`).

| Open                                 | Expect                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Sidebar catalog                      | 27 components. Search, select, and see usage counts.                                                                        |
| Sidebar, Unused filter, `/ui/usage`  | `LegacyBanner` and `OrphanChip` are dead and unused (never rendered).                                                       |
| `/`                                  | Hierarchy `Layout > FeatureGrid > FeatureTile > Card > Badge`. Home links to every route.                                   |
| Route sweep                          | Visits linked routes, including the nested `/rules/*` pages and the `/old-dashboard` redirect.                              |
| `/tokens`                            | Style provenance for inline, global CSS and CSS Modules (`Card`). Findings below.                                           |
| `/dashboard`, `/components`          | Props, States (hover, focus, disabled on `Button`), Cascade and Impact views. `layout/proximity` between the close buttons. |
| `/rules/layout`                      | `layout/proximity` (chips 2px apart), `layout/zero-size`, `layout/overflow`.                                                |
| `/rules/errors`                      | `console/error`, `image/failed`, `prop/missing-required`. Click the button for `render/error`.                              |
| `/rules/a11y`                        | `a11y/contrast`.                                                                                                            |
| `/extract`                           | `component/extract-candidate`: a large hardcoded block and three repeated plan blocks.                                      |
| Inspector, Quality and Code sections | Select any element for quality notes and source location.                                                                   |
| Drawer, Tests tab                    | 6 Vitest tests across `Badge`, `Button`, `Stat`. Other components show no tests.                                            |

### Rules that need no browser (found by the scan)

| Rule                                        | Where                                                              |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `token/hardcoded-match`, `token/overridden` | `src/styles/tokens-demo.css` (`#0066cc`, `0.5rem`)                 |
| `token/near-match`                          | `src/styles/tokens-demo.css` (`margin: 15px` vs `--space-4: 16px`) |
| `token/undefined-var`                       | `src/styles/tokens-demo.css` (`var(--accent-colour)`)              |
| `token/duplicate`                           | `--accent` and `--space-4` redefined in `tokens-demo.css`          |
| `style/redundant-rules`                     | `.token-demo__twin-a` and `.token-demo__twin-b`                    |
| `selector/leak`                             | `*`, `a` and `button` rules in `src/app/globals.css`               |
| `component/extract-candidate`               | `src/app/extract/page.tsx`                                         |

### Rules that need live measurement

These appear after the page renders in the App inspector: `layout/proximity`,
`layout/zero-size`, `layout/overflow`, `a11y/contrast`, `image/failed`,
`console/error`, `render/error`, `prop/missing-required`.
