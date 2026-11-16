# Other Adapters (WIP)

These adapters are **not yet implemented** and remain private (`"private": true`). They are not published to npm.

---

## Remix / React Router v7

**Package**: `@snoopui/adapter-remix` (private)

### Planned Integration

Remix uses Vite as its bundler, so the adapter would leverage the Vite plugin:

```ts
// remix.config.ts (planned)
import { defineConfig } from '@remix-run/dev';
import { snoop } from '@snoopui/adapter-vite';

export default defineConfig({
  // Vite plugin handles tagging, dashboard, agent
  plugins: [snoop()],
});
```

### Architecture (Planned)

```mermaid
flowchart TD
    subgraph "Remix App"
        RC[remix.config.ts] --> VP[Vite Plugin: snoop()]
        VP --> TM[transformIndexHtml: inject agent]
        VP --> TSF[transform: tagSource]
        VP --> MW[Middleware: /ui, /__snoop]
    end

    subgraph "Runtime (Browser)"
        TM --> AG[Agent Script Injected]
        AG --> WS[WebSocket to Dashboard]
    end

    subgraph "Snoop Server"
        MW --> HTTP[HTTP: Manifest, Styles, Diagnostics]
        WS --> WSS[WS Bridge: Agent ↔ Dashboard]
    end
```

### Status

| Feature         | Status                      |
| --------------- | --------------------------- |
| Source tagging  | ⏳ Via Vite plugin          |
| Dashboard `/ui` | ⏳ Via Vite middleware      |
| Agent injection | ⏳ Via `transformIndexHtml` |
| SSR support     | ⏳ Needs investigation      |
| React Router v7 | ⏳ Planned                  |

---

## TanStack Router

**Package**: `@snoopui/adapter-tanstack` (private)

### Planned Integration

TanStack Router is a client-side router, typically used with Vite:

```ts
// vite.config.ts (planned)
import { defineConfig } from 'vite';
import { snoop } from '@snoopui/adapter-vite';

export default defineConfig({
  plugins: [snoop()],
});
```

### Architecture (Planned)

```mermaid
flowchart TD
    subgraph "TanStack App"
        VC[vite.config.ts] --> VP[Vite Plugin: snoop()]
        VP --> TM[transformIndexHtml: inject agent]
        VP --> TSF[transform: tagSource]
        VP --> MW[Middleware: /ui, /__snoop]
    end

    subgraph "Runtime (Browser)"
        TM --> AG[Agent Script Injected]
        AG --> WS[WebSocket to Dashboard]
    end

    subgraph "Snoop Server"
        MW --> HTTP[HTTP: Manifest, Styles, Diagnostics]
        WS --> WSS[WS Bridge: Agent ↔ Dashboard]
    end
```

### Status

| Feature            | Status                      |
| ------------------ | --------------------------- |
| Source tagging     | ⏳ Via Vite plugin          |
| Dashboard `/ui`    | ⏳ Via Vite middleware      |
| Agent injection    | ⏳ Via `transformIndexHtml` |
| File-based routing | ⏳ Compatible               |

---

## Why Stubs?

1. **MVP Scope**: Only Vite + Next.js in MVP (handbook)
2. **Remix**: Needs SSR/hydration investigation for agent injection
3. **TanStack**: Pure client router - should work via Vite plugin
4. **Resources**: Focus on core stability first

---

## Contributing

Want to implement one? See:

- `packages/adapter-remix/` - Vite-based, similar to Vite adapter
- `packages/adapter-tanstack/` - Vite-based, simpler (no SSR)

Reference implementations:

- `packages/adapter-vite/src/vite.ts` - Full Vite plugin
- `packages/adapter-next/src/index.ts` - Next.js webpack/Turbopack integration

---

## Related

- [Vite Adapter](./vite-adapter.md) - Reference implementation
- [Next.js Adapter](./nextjs-adapter.md) - Webpack-based reference
