# Examples

Demo apps live here. Both render the same component tree so scanner and style
resolver results can be compared.

- `demo-modern` — React 19, Vite 8, Tailwind 4, CSS `@theme`
- `demo-legacy` — React 18, Vite 7, Tailwind 3, `tailwind.config.*` theme

Each demo links the local `snoop-ui` package and registers the dev-only Vite
plugin.

```bash
pnpm install
pnpm build

# Run one demo
pnpm --dir examples/demo-modern dev

# Scan one demo
cd examples/demo-modern
pnpm snoop scan
```

`examples/demo-*/dist` is build output and is ignored by Git.
