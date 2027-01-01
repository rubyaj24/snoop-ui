# @snoopui/adapter-next

[![npm version](https://img.shields.io/npm/v/@snoopui/adapter-next)](https://www.npmjs.com/package/@snoopui/adapter-next)
[![npm downloads per week](https://img.shields.io/npm/dw/@snoopui/adapter-next)](https://www.npmjs.com/package/@snoopui/adapter-next)
[![npm downloads per month](https://img.shields.io/npm/dm/@snoopui/adapter-next)](https://www.npmjs.com/package/@snoopui/adapter-next)
[![total npm downloads](https://img.shields.io/npm/dt/@snoopui/adapter-next)](https://www.npmjs.com/package/@snoopui/adapter-next)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/@snoopui/adapter-next)](https://socket.dev/npm/package/@snoopui/adapter-next)

The Next.js adapter for Snoop. **Internal package.** It is a dependency of
[`snoop-ui`](../../snoop-ui/docs/README.md) and its API may change without notice. Do not
install it directly: install `snoop-ui` and import from `snoop-ui/next`.

Supports Next.js `^15.0.0 || ^16.0.0`, App Router, development only, with both
Turbopack and webpack. The setup steps, architecture diagram and troubleshooting
live in the [Next.js adapter guide](../../../docs/nextjs-adapter.md); this page
describes the package itself.

## Usage

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({
  // your Next.js config
});
```

```ts
// instrumentation.ts (or src/instrumentation.ts, next to the app directory)
export async function register() {
  if (process.env.NODE_ENV === 'production') return;
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { register: registerSnoop } = await import('snoop-ui/next');
    registerSnoop();
  }
}
```

Run `npx snoop init` to create `snoop.config.ts` and add the dev-only agent
`<script>` tag to the root layout. Then start `next dev` and open the dashboard
at `http://127.0.0.1:4123/ui`.

## API

### `withSnoop(nextConfig, options?)`

Returns the Next config with Snoop added. In production builds it returns the
config unchanged. In development it:

- adds a webpack `pre` loader and Turbopack rules for `*.tsx` and `*.jsx` that
  tag intrinsic JSX elements with `data-snoop-src="file:line:col"` (the loader is
  CommonJS, `dist/loader.cjs`; a file it cannot tag is returned unchanged);
- resolves the Snoop port, the app URL and the allowed origins.

Options (all optional):

| Option           | Default                             | Meaning                                                                                                                            |
| ---------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `basePath`       | `/ui`                               | Where the dashboard is served                                                                                                      |
| `appUrl`         | `http://localhost:3000` (or `PORT`) | App URL loaded in the dashboard preview                                                                                            |
| `cache`          | `true`                              | Content-hash scan cache                                                                                                            |
| `runtime`        | `true`                              | Serve the runtime agent                                                                                                            |
| `port`           | `4123` (or `SNOOP_PORT`)            | Snoop server port on `127.0.0.1`. A taken port is an error; Snoop never falls back to another port                                 |
| `allowedOrigins` | none                                | Extra exact app origins allowed to reach the Snoop server. `localhost` and `127.0.0.1` on port 3000 (or `PORT`) are always allowed |

### `register()`

Starts the Snoop HTTP and WebSocket server from the instrumentation hook. It
does nothing in production or on the Edge runtime, and is idempotent. It does
not inject the agent; the layout tag from `snoop init` does that.

### Other exports

`startSnoopServer`, `stopSnoopServer`, `getSnoopOptions`, `resolveSnoopPort` and
`createNextPlugin`, mainly for tests and tooling. The default export is
`withSnoop`. The package also exposes `./register`.

## Isolated canvas

`snoop init` offers to add `app/snoop-canvas/page.snoop.tsx` (or
`src/app/...`), a [snoop] step it applies only after you confirm:

```tsx
'use client';
import SnoopCanvas from 'snoop-ui/next/canvas';

export default function SnoopCanvasPage() {
  return <SnoopCanvas />;
}
```

The dashboard's Canvas tab then loads `/snoop-canvas?component=<id>` from your
app, so the component is compiled by Next with your own config, CSS, fonts and
images, and rendered inside your root layout.

- **Dev only.** In `next dev`, `withSnoop()` adds `snoop.tsx` to
  `pageExtensions`, so the file is a page only there. `next build` does not
  treat it as a page, and `snoop-ui/next/canvas` is then a stub that imports
  nothing. `next:prod-check` fails if the route reaches a build.
- **Generated files.** After each scan the Snoop server writes
  `.snoop/next-canvas/components.mjs`, one `import()` per component, and
  `canvas.mjs`, the canvas itself. Nothing is written outside `.snoop/`.
- **What renders.** Client components, with placeholder values for required
  props. Next.js route files (`page`, `layout`, …) and components that import
  `server-only`, `next/headers`, `next/server` or `next/cache` are not in the
  map; the canvas says why and the App view shows them.
- **Remove it** by deleting the `snoop-canvas` folder.

## Limits

- The dashboard and agent connect over a fixed port, so the app origin differs
  from the Snoop origin. The WebSocket and `/__snoop/session` accept only
  allow-listed app origins and require the session token.
- Next.js 14 and the Pages Router are not supported.

## Production safety

Snoop code, `data-snoop-src` tags, the agent URL and the canvas route must not
appear in a production build. The adapter's tests include a leak check for
this.

## Development

```bash
pnpm --filter @snoopui/adapter-next build   # tsup, then the browser agent via Vite
pnpm --filter @snoopui/adapter-next test
pnpm --filter @snoopui/adapter-next typecheck
```

The dashboard files are not built here. The adapter reads them from the
installed `@snoopui/adapter-vite` build (`dist/client`).

## License

MIT. See the repository [LICENSE](../../../LICENSE).
