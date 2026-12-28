# @snoopui/unplugin

A placeholder for a future bundler-agnostic Snoop plugin. **It does not contain
the tagging transform or any shared logic today, and no other Snoop package
imports it.** Do not install it directly.

## Current state

`src/index.ts` exports two small factories, `createVitePlugin` and
`createSnoopPlugin`, plus the option types `SnoopPluginOptions` and
`SnoopUnpluginOptions`. Both factories forward to `snoop()` from
[`@snoopui/adapter-vite`](../../adapter-vite/docs/README.md) through a CommonJS `require`.

Known problems with the current code:

- The package is ESM-only (`"type": "module"`), where `require` is not defined.
  The forwarding calls are therefore not expected to work in a built ESM
  consumer.
- It does not declare `@snoopui/adapter-vite` as a dependency, while
  `@snoopui/adapter-vite` declares this package as one. Making the forwarding
  work would create a dependency cycle.
- `unplugin` and the Babel packages are listed as dependencies but not used.

The real implementations live elsewhere:

| Concern                                | Where it lives                                                         |
| -------------------------------------- | ---------------------------------------------------------------------- |
| JSX source tagging (`data-snoop-src`)  | `@snoopui/core`, `src/runtime/tagging.ts`                              |
| Vite plugin                            | [`@snoopui/adapter-vite`](../../adapter-vite/docs/README.md)                           |
| Next.js integration                    | [`@snoopui/adapter-next`](../../adapter-next/docs/README.md)                           |

## Direction

The project decision (see `AGENTS.md`) is that the server core stays
bundler-agnostic so an `unplugin` can be added later without a rewrite. The
tagging code in core is the part that would move or be wrapped here. Support for
webpack, Rspack or esbuild is explicitly out of scope until the workbench is
stable, and Next.js ships only as `snoop-ui/next`.

Until that work is scheduled, either keep this package as an empty placeholder
or remove it. That decision is open.

## Development

```bash
pnpm --filter @snoopui/unplugin build
pnpm --filter @snoopui/unplugin typecheck
```

## License

MIT. See [LICENSE](../LICENSE).
