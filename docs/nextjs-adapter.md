# Next.js Adapter

Snoop Next.js adapter integrates with Next.js 15.3+ App Router (Turbopack + Webpack) to provide:
- Source tagging via Webpack loader
- Dashboard at `/ui` via rewrites
- Runtime agent injection via instrumentation hook

## Installation

```bash
pnpm add snoop-ui @snoopui/adapter-next
```

## Quick Start

### 1. Configure `next.config.ts`

```ts
import { withSnoop } from '@snoopui/adapter-next';

export default withSnoop({
  // your Next.js config
});
```

### 2. Add Instrumentation Hook

Create `instrumentation.ts` in your project root:

```ts
export function register() {
  require('@snoopui/adapter-next/register');
}
```

### 3. Run Dev Server

```bash
pnpm dev
# Open http://localhost:3000/ui
```

---

## Architecture

```mermaid
flowchart TD
    subgraph "Next.js App"
        NC[next.config.ts] --> WR[Rewrites: /ui/*, /__snoop/*]
        NC --> WL[Webpack Loader: tagSource]
        NC -.-> TP[Turbopack: placeholder]
        IT[instrumentation.ts] --> RG[register()]
    end

    subgraph "Runtime (Browser)"
        RG --> AG[Agent Script Injected]
        AG --> WS[WebSocket to Dashboard]
        WS --> MS[Measure Geometry/Styles]
        MS --> SN[Send Snapshots]
    end

    subgraph "Snoop Server"
        WS --> HTTP[HTTP: Manifest, Styles, Diagnostics]
        WS --> WSS[WS Bridge: Agent ↔ Dashboard]
    end

    style TP fill:#f9f,stroke:#333,stroke-dasharray: 5 5
```

---

## Configuration

### `withSnoop` Options

```ts
interface SnoopNextOptions {
  /** Dashboard base path. Default: '/ui' */
  basePath?: string;
  /** App URL in preview iframe. Default: '/' */
  appUrl?: string;
  /** Enable content-hash cache. Default: true */
  cache?: boolean;
  /** Inject runtime agent. Default: true */
  runtime?: boolean;
  /** Snoop server port. Default: 0 (auto) */
  port?: number;
}
```

### Example with Options

```ts
import { withSnoop } from '@snoopui/adapter-next';

export default withSnoop({
  basePath: '/ui',
  appUrl: '/',
  cache: true,
  runtime: true,
}, {
  // next.js config options
  reactStrictMode: true,
});
```

---

## How It Works

### 1. Source Tagging (Webpack)

```mermaid
sequenceDiagram
    participant App as Next.js App
    participant WL as Webpack Loader
    participant TS as tagSource()
    participant Out as Tagged JSX

    App->>WL: Import .tsx/.jsx
    WL->>TS: tagSource(source, { file, extension })
    TS->>TS: Babel parse + traverse
    TS->>TS: Add data-snoop-src="file:line:col"
    TS->>Out: Return tagged code
    Out->>App: Compiled with source tags
```

The Webpack loader runs only in development (`dev && !isServer`) and adds `data-snoop-src` attributes to intrinsic JSX elements.

### 2. Dashboard Rewrites

```mermaid
flowchart LR
    Browser -->|/ui/*| Next[Next.js Dev Server]
    Next -->|Rewrite| Snoop[Snoop Server :3xxx]
    Browser -->|/__snoop/*| Next
    Next -->|Rewrite| Snoop
```

The `rewrites()` config proxies `/ui/*` and `/__snoop/*` to the Snoop server running on a separate port.

### 3. Agent Injection

```mermaid
sequenceDiagram
    participant Next as Next.js
    participant Instr as instrumentation.ts
    participant Reg as register()
    participant HTML as HTML Response
    participant Browser as Browser

    Next->>Instr: Load instrumentation hook
    Instr->>Reg: Register agent injection
    Reg->>HTML: Inject <script src="/__snoop/agent.js">
    HTML->>Browser: Page with agent
    Browser->>Snoop: WS connect + ready
    Snoop->>Browser: Dashboard UI
```

---

## Turbopack Support

> **Status**: Placeholder only

Turbopack doesn't have a stable loader API yet. The adapter includes a `turbopack` config no-op:

```ts
turbopack: (config) => config  // No tagging in Turbopack yet
```

**Workaround**: Next.js falls back to Webpack for dev when custom loaders are used. Tagging works via Webpack.

---

## File Structure

```
your-app/
├── next.config.ts           # withSnoop() wrapper
├── instrumentation.ts       # register() call
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   └── page.tsx
│   └── components/
│       └── Button.tsx
└── .snoop/                  # Snoop cache (gitignored)
    ├── manifest.json
    ├── cache/
    └── baseline.json
```

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| **Dashboard not loading** | Check `/__snoop/session` returns valid token |
| **Agent not connecting** | Verify WebSocket upgrade on `/__snoop/ws` |
| **No source tags** | Ensure `dev && !isServer` in Webpack config |
| **TypeScript errors** | Add `src/types/css-modules.d.ts` for CSS imports |
| **Turbopack errors** | Remove `turbopack` from next.config.ts if issues |

---

## Demo

See `examples/demo-next/` for a working demo mirroring the Vite demo-modern component set.

```bash
cd examples/demo-next
pnpm install
pnpm dev
# http://localhost:3000/ui
```

### Motion Previews

| Feature | Preview |
|---------|---------|
| **Select Card** | ![Select Card](../assets/motion/Snoop%20UI%20%C2%B7%20Motion%2001%20%C2%B7%20Select%20card.gif) |
| **Inspect Gap** | ![Inspect Gap](../assets/motion/Snoop%20UI%20%C2%B7%20Motion%2002%20%C2%B7%20Inspect%20gap.gif) |

---

## Related

- [Vite Adapter](../vite-adapter.md)
- [Architecture Overview](../architecture.md)
- [Style Resolution](../style-resolution.md)