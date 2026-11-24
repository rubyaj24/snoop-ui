# @snoopui/runtime

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/runtime` is a small browser agent that measures rendered boxes, reads the CSS cascade, and catches render errors. It runs inside the app's dev iframe and communicates with the Snoop server via WebSocket. The agent is dev-only and is stripped from production builds via `apply: 'serve'` Vite plugin configuration.

### Overview

The runtime agent is injected into the running React app and performs the following:

- Measures element geometry via `getBoundingClientRect()`
- Reads computed styles via `getComputedStyle()`
- Sends measurements to the dashboard server
- Receives rule diagnostics from the server
- Handles overlay rendering and pop-out fallback

### Usage

The agent is automatically included when the Vite plugin `snoop-ui/vite` is used. No manual installation required.

```ts
// vite.config.ts
import snoop from 'snoop-ui/vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

The agent appears as a virtual module `@snoopui/agent` and is bundled into the app's dev build only.

### API

**Agent Interface (internal, not typically imported directly):**

```ts
// The agent is served as a virtual module:
// <script type="module" src="@snoopui/agent"></script>
// or imported via: import { measure } from '@snoopui/agent'
```

**Measurement Types:**

```ts
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

interface MeasuredElement {
  src: string; // `file:line:col` from data-snoop-src
  tag: string; // JSX element tag name
  rect: Rect; // Geometry rectangle
}
```

**Bridge Protocol:**

```ts
// Messages travel between dashboard and agent via WebSocket.
// Role: 'agent' | 'dashboard'
// Never interpreted by the server (relay-only).
```

### Development

```bash
# Install
pnpm install

# Build the runtime agent
pnpm build   # tsup, outputs dist/agent.js

# The agent is automatically included via the Vite plugin

# Tests
pnpm test     # Vitest unit tests

# Test:browser (if Chromium available)
pnpm test:browser  # E2e tests with real Chrome
```

### Build

```bash
pnpm build
```

Built with `tsup`:

- Entry: `src/index.ts`
- Name: `SnoopAgent`
- Formats: `['es']`
- OutDir: `dist/`
- Minify: off in dev, on for production (excluded from prod builds)
- Target: `es2022`

The agent is **dev-only**: `apply: 'serve'` ensures it is absent from production bundles.

### Test

```bash
pnpm test     # Unit tests for agent-entry, loader, port
pnpm test:browser  # Real-browser parity tests (headless Chrome)
```

Tests verify: geometry measurements match browser DevTools, computed style resolution, WebSocket message format, overlay rendering, and production leak check (no Snoop code in production output).

### License

MIT. See `LICENSE` file for details.
