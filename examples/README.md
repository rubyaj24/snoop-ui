# Examples

All demos are the same "Snoop Social" app with built-in findings to explore.

- `demo-vite` — React 19, Vite 8, Tailwind 4 with CSS `@theme`; the human-facing
  workbench showcase. Used by browser parity and the quickstart e2e.
- `demo-next` — Next.js App Router demo for `snoop-ui/next`.
- `demo-modern` / `demo-legacy` — mirrored React 19 + Vite 8 + Tailwind 4 and
  React 18 + Vite 6 + Tailwind 3 compatibility fixtures. They must stay
  byte-identical and match `tests/golden/demo.manifest.json`; `demo-legacy` also
  exercises Tailwind v3 `resolveConfig`.

```bash
pnpm install
pnpm build

# Run a demo
pnpm --dir examples/demo-vite dev
pnpm --dir examples/demo-next dev

# Scan the Vite demo
cd examples/demo-vite
pnpm snoop scan
```

`examples/demo-*/dist` and `.next` are build output and are ignored by Git.
