# Vite Adapter

Snoop Vite plugin integrates with Vite 6+ to provide:

- Source tagging via Vite transform
- Dashboard at `/ui` via dev middleware
- Runtime agent injection via `transformIndexHtml`

## Installation

```bash
pnpm add snoop-ui
# or
pnpm add @snoopui/adapter-vite
```

## Quick Start

### 1. Configure `vite.config.ts`

```ts
import { defineConfig } from 'vite';
import { snoop } from '@snoopui/adapter-vite';

export default defineConfig({
  plugins: [snoop()],
});
```

### 2. Run Dev Server

```bash
pnpm dev
# Open http://localhost:5173/ui
```

---

## Architecture

```mermaid
flowchart TD
    subgraph "Vite Dev Server"
        VC[vite.config.ts] --> PL[Plugin: snoop()]
        PL --> TM[transformIndexHtml: inject agent]
        PL --> TSF[transform: tagSource]
        PL --> MW[Middleware: /ui, /__snoop]
    end

    subgraph "Runtime (Browser)"
        TM --> AG[Agent Script Injected]
        AG --> WS[WebSocket to Dashboard]
        WS --> MS[Measure Geometry/Styles]
        MS --> SN[Send Snapshots]
    end

    subgraph "Snoop Server"
        MW --> HTTP[HTTP: Manifest, Styles, Diagnostics]
        WS --> WSS[WS Bridge: Agent ↔ Dashboard]
    end
```

---

## Configuration

### `snoop()` Options

```ts
interface SnoopPluginOptions {
  /** Dashboard base path. Default: '/ui' */
  basePath?: string;
  /** App URL in preview iframe. Default: '/' */
  appUrl?: string;
  /** Enable content-hash cache. Default: true */
  cache?: boolean;
  /** Inject runtime agent. Default: true */
  runtime?: boolean;
  /** Custom dashboard client dir */
  clientDir?: string;
}
```

### Example with Options

```ts
import { defineConfig } from 'vite';
import { snoop } from '@snoopui/adapter-vite';

export default defineConfig({
  plugins: [
    snoop({
      basePath: '/ui',
      appUrl: '/',
      cache: true,
      runtime: true,
    }),
  ],
});
```

---

## How It Works

### 1. Source Tagging (Vite Transform)

```mermaid
sequenceDiagram
    participant App as Vite App
    participant PL as snoop() Plugin
    participant TS as tagSource()
    participant Out as Tagged JSX

    App->>PL: Import .tsx/.jsx
    PL->>TS: tagSource(source, { file, extension })
    TS->>TS: Babel parse + traverse
    TS->>TS: Add data-snoop-src="file:line:col"
    TS->>Out: Return tagged code
    Out->>App: Compiled with source tags
```

The Vite transform runs during dev (`apply: 'serve'`) and adds `data-snoop-src` attributes to intrinsic JSX elements.

### 2. Dashboard & API Middleware

```mermaid
flowchart LR
    Browser -->|/ui/*| Vite[Vite Dev Server]
    Vite -->|Middleware| Snoop[Snoop Server]
    Browser -->|/__snoop/*| Vite
    Vite -->|Middleware| Snoop
```

The plugin registers Connect middleware for `/ui/*` (dashboard) and `/__snoop/*` (API + WS).

### 3. Agent Injection (transformIndexHtml)

```mermaid
sequenceDiagram
    participant Vite as Vite Dev Server
    participant PL as snoop() Plugin
    participant HTML as index.html
    participant Browser as Browser

    Vite->>PL: transformIndexHtml (order: 'pre')
    PL->>HTML: Inject <script type="module" src="/__snoop/agent.js">
    HTML->>Browser: Page with agent
    Browser->>Snoop: WS connect + ready
    Snoop->>Browser: Dashboard UI
```

The `order: 'pre'` ensures injection happens before Vite's own HTML processing.

---

## File Structure

```
your-app/
├── vite.config.ts           # snoop() plugin
├── index.html
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   └── components/
│       └── Button.tsx
└── .snoop/                  # Snoop cache (gitignored)
    ├── manifest.json
    ├── cache/
    │   └── scanner.v5.json
    └── baseline.json
```

---

## Troubleshooting

| Issue                         | Solution                                            |
| ----------------------------- | --------------------------------------------------- |
| **Dashboard not loading**     | Check `/__snoop/session` returns valid token        |
| **Agent not connecting**      | Verify WebSocket upgrade on `/__snoop/ws`           |
| **No source tags**            | Ensure plugin runs in `dev` mode (`apply: 'serve'`) |
| **CSS Modules not resolving** | Vite handles via `transformRequest`                 |
| **Tailwind v4 tokens**        | Uses CSS `@theme` variables                         |

---

## Demo

See `examples/demo-vite/` (React 19 + Vite 8 + Tailwind 4, CSS `@theme`),
`examples/demo-legacy/` (React 18 + Vite 6 + Tailwind 3), or
`examples/demo-next/` (Next.js App Router).

```bash
cd examples/demo-vite
pnpm install
pnpm dev
# http://localhost:5173/ui
```

### Motion Previews

| Feature         | Preview                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------- |
| **Select Card** | ![Select Card](../assets/motion/Snoop%20UI%20%C2%B7%20Motion%2001%20%C2%B7%20Select%20card.gif) |
| **Inspect Gap** | ![Inspect Gap](../assets/motion/Snoop%20UI%20%C2%B7%20Motion%2002%20%C2%B7%20Inspect%20gap.gif) |

---

## Related

- [Next.js Adapter](../nextjs-adapter.md)
- [Architecture Overview](../architecture.md)
- [Style Resolution](../style-resolution.md)
