# @snoopui/runtime

[![npm version](https://img.shields.io/npm/v/@snoopui/runtime)](https://www.npmjs.com/package/@snoopui/runtime)
[![npm downloads per week](https://img.shields.io/npm/dw/@snoopui/runtime)](https://www.npmjs.com/package/@snoopui/runtime)
[![npm downloads per month](https://img.shields.io/npm/dm/@snoopui/runtime)](https://www.npmjs.com/package/@snoopui/runtime)
[![total npm downloads](https://img.shields.io/npm/dt/@snoopui/runtime)](https://www.npmjs.com/package/@snoopui/runtime)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/@snoopui/runtime)](https://socket.dev/npm/package/@snoopui/runtime)

The Snoop browser agent. It runs inside the app being inspected, measures
rendered elements, and talks to the Snoop dashboard over a WebSocket. It is
built as one self-contained ES module and is not meant to be installed by hand.

## How it is delivered

- With Vite, [`@snoopui/adapter-vite`](../../adapter-vite/docs/README.md) serves the built file as the
  virtual module `virtual:snoop-agent` and injects it into the dev HTML. The
  plugin applies to `serve` only, so the agent never reaches a production build.
- With Next.js, [`@snoopui/adapter-next`](../../adapter-next/docs/README.md) serves it at
  `/__snoop/agent.js` on the Snoop server (`127.0.0.1:4123`), and `snoop init`
  adds the dev-only `<script>` tag to the root layout.

## What the agent does

- Measures the geometry of source-tagged elements (`data-snoop-src`) with
  `getBoundingClientRect()`. It measures visible elements by default.
- Reads computed styles with `getComputedStyle()`, with full detail only for the
  selected element.
- Draws the selection, hover and box-model overlay inside the app document.
- Forces pseudo-states (`:hover`, `:focus`, `:active`, `:focus-visible`,
  `:focus-within`) on the selected element for inspection.
- Records render errors and `console.error` output against the nearest tagged
  element so the `render/error` and `console/error` rules can report them.
- Loads `axe-core` on demand for the `a11y/axe` rule.

It stays idle until the dashboard asks for measurements. An open dev server
without the dashboard costs one WebSocket.

The agent connects to `/__snoop/session` for a session token and then to
`/__snoop/ws`. The server relays messages by role and never reads their payloads.
It reconnects automatically if the connection drops.

## API

The entry point starts the agent on import. The package also exports:

```ts
import { startAgent } from '@snoopui/runtime';

startAgent({
  sessionEndpoint: '/__snoop/session', // default
  websocketEndpoint: '/__snoop/ws', // default
});
```

`startAgent` does nothing outside a browser. The protocol types (`Rect`,
`MeasuredElement`, `ElementDetail`, `AgentMessage`, `DashboardMessage`, ...) are
re-exported from `@snoopui/core/runtime/protocol.js`, where they are defined.

## Constraints

- No Node built-ins: the agent must run in the browser.
- Self-contained: the `@snoopui/core/runtime/*` helpers are bundled into
  `dist/agent.js`, so the host app resolves no bare imports.
- Size is budgeted. `pnpm bundle:size` at the repository root fails when the
  agent grows past its limit.

## Development

```bash
pnpm --filter @snoopui/runtime build       # vite build, outputs dist/agent.js
pnpm --filter @snoopui/runtime test
pnpm --filter @snoopui/runtime typecheck
pnpm test:browser                          # from the root: parity against a real Chrome
```

The browser parity check compares Snoop's geometry and computed styles with the
browser's own values within 1px. It skips locally when no Chrome is found and
fails in CI when the browser is missing. The runtime package's own unit test is
currently a placeholder; behavior is covered by the core and browser tests.

## License

MIT. See [LICENSE](../LICENSE).
