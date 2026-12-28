# snoop-ui

The package users install. It is a thin wrapper that exposes the Snoop
workbench through one short name. It contains no logic of its own; each entry
point re-exports one of the scoped `@snoopui/*` packages.

```bash
npm install -D snoop-ui
```

## Entry points

| Import          | Provides                                                                                                                               | Backed by                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `snoop-ui`      | `defineConfig`, `scanProject`, schemas, rules and the rest of core's public API; also `withSnoop` and `register` from the Next adapter | [`@snoopui/core`](../../core/docs/README.md), [`@snoopui/adapter-next`](../../adapter-next/docs/README.md) |
| `snoop-ui/vite` | The Vite plugin (default export, also `snoop`)                                                                                         | [`@snoopui/adapter-vite`](../../adapter-vite/docs/README.md)                                               |
| `snoop-ui/next` | `withSnoop` and `register` for Next.js App Router                                                                                      | [`@snoopui/adapter-next`](../../adapter-next/docs/README.md)                                               |
| `snoop` (bin)   | `snoop init` and `snoop scan`                                                                                                          | [`@snoopui/cli`](../../cli/docs/README.md)                                                                 |

The browser agent ([`@snoopui/runtime`](../../runtime/docs/README.md)) is
bundled by the adapters and is not a direct entry point.

## Vite

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

Start the dev server and open `/ui` on its origin, for example
`http://localhost:5173/ui`.

## Next.js

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({});
```

Next.js also needs the instrumentation hook and a layout script tag. Follow the
[Next.js adapter guide](../../../docs/nextjs-adapter.md). The dashboard runs at
`http://127.0.0.1:4123/ui`.

## Configuration

```ts
// snoop.config.ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{tsx,ts,jsx,js}'],
  rules: { 'token/near-match': 'info', 'a11y/axe': 'off' },
});
```

`npx snoop init` creates this file if it does not exist. The full option list is
in the [configuration reference](../../../docs/config.md).

## Requirements

| Dependency   | Range                            |
| ------------ | -------------------------------- |
| Node         | `>=22.18.0`                      |
| React        | `^18.3.0 \|\| ^19.0.0`           |
| Vite         | `^6.3.1 \|\| ^7.0.0 \|\| ^8.0.0` |
| Next.js      | `^15.0.0 \|\| ^16.0.0`           |
| Tailwind CSS | `^3.4.0 \|\| ^4.0.0` (optional)  |

Vite and Next.js are peers for their own integration only. The package is ESM
only, development-only, local-first, and makes no outbound network calls.

## Development

The wrapper has no build step; its published files are `index.js`, `vite.js`,
`next.js`, `bin.js` and their `.d.ts` files. Develop against the workspace from
the repository root:

```bash
pnpm install
pnpm check        # the single local gate; matches CI
pnpm pack:smoke   # packs the wrapper and opens /ui in a fresh fixture
```

## License

MIT. See [LICENSE](../LICENSE).
