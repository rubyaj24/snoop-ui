# Examples

Demo apps live here. Both render the same component tree so scanner and style
resolver results can be compared.

- `demo-modern` — React 19, Vite 8, Tailwind 4, CSS `@theme`
- `demo-legacy` — React 18, Vite 7, Tailwind 3, `tailwind.config.*` theme

`demo-tokens` is a separate showcase. It is not part of the mirrored pair, so it
has its own component set and is not covered by the golden manifest.

- `demo-tokens` — React 19, Vite 8, plain CSS custom properties, CSS Modules,
  and inline styles (no Tailwind). It defines colour, spacing, and radius
  tokens and plants one finding per rule so the dashboard has something to show:

  | Where                             | Rule                    | Finding                                         |
  | --------------------------------- | ----------------------- | ----------------------------------------------- |
  | `Card.module.css` `border-radius` | `token/hardcoded-match` | `20px` matches `--radius-lg`                    |
  | `Badge.module.css` `color`        | `token/hardcoded-match` | `#713fff` matches `--color-accent`              |
  | `Card.module.css` `gap`           | `token/near-match`      | `15px` is 1 px from `--space-4`                 |
  | `Alert.module.css` `border`       | `token/undefined-var`   | `--colour-danger` is a typo of `--color-danger` |

Each demo links the local `snoop-ui` package and registers the dev-only Vite
plugin.

```bash
pnpm install
pnpm build

# Run one demo
pnpm --dir examples/demo-modern dev
pnpm --dir examples/demo-tokens dev

# Scan one demo
cd examples/demo-modern
pnpm snoop scan
```

`examples/demo-*/dist` is build output and is ignored by Git.
