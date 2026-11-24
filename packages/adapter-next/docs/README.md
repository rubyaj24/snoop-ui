# @snoopui/adapter-next

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/adapter-next` provides the Next.js App Router adapter for Snoop. It supports Next.js `^15.0.0 || ^16.0.0` with App Router only (no webpack, no Turbopack in this package — those are handled by the core scanner). The adapter wires the `withSnoop()` function, registers a fixed-port server (`127.0.0.1:4123`), and integrates the tagging transform and runtime agent for Next.js projects.

### Usage

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({});
```

```ts
// vite.config.ts (if also using Vite)
import snoop from 'snoop-ui/vite';
import next from '@vitejs/plugin-next';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [snoop(), react(), next()],
});
```

### API

**`withSnoop()` HOC:**

```ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({
  // Options (all optional)
  // port: 4123,     // Fixed port for Snoop server
  // agentUrl: 'http://127.0.0.1:4123',  // Custom WebSocket URL
});
```

**`withSnoop()` wires:**

1. **Webpack pre-loader** and **Turbopack rules** — tags JSX with `data-snoop-src="file:line:col"`
2. **Fixed-port server** — `127.0.0.1:4123` (Snoop dashboard + WebSocket bridge)
3. **`register()`** — starts the Snoop server from `instrumentation.ts`
4. **Dev-only agent script** — injected into `instrumentation.ts`, idempotent, skipped when layout cannot be parsed
5. **Production leak check** — ensures no Snoop code/tags/agent URL in production output

**`withSnoop()` is injected as a Next.js config modifier. It runs only in dev mode.**

### Configuration

The adapter integrates with `snoop.config.ts`:

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({
  // Pass options to customize Snoop behavior
  // config: { /* snoop config */ }
});
```

The fixed port `127.0.0.1:4123` is used so the agent can connect directly to the dashboard without port negotiation.

### Development

```bash
# Install
pnpm install

# Build the adapter
pnpm build:adapter-next  # or: pnpm --filter @snoopui/adapter-next run build

# Development workflow
# 1. Start Next.js dev server (usually `next dev`)
# 2. Open http://127.0.0.1:4123/ui for the dashboard
# 3. The agent connects automatically

# Run tests
pnpm test

# Lint
pnpm lint

# Format
pnpm format
```

### Build

```bash
pnpm build:adapter-next
```

Built with `tsup`:

- Configures Next.js with `withSnoop()`
- Registers Webpack `pre` loader and Turbopack rules
- Wires `register()` from `instrumentation.ts`
- Fixed port: `127.0.0.1:4123`
- Production leak check: checks that no Snoop code/tags/agent URL appears in production output
- Fixed-port server started via `instrumentation.ts` via `register()`

### Test

```bash
pnpm test     # Vitest tests for withSnoop(), loader, server lifecycle
pnpm test:browser  # E2e: Webpack, Turbopack, and production leak check
```

Test coverage includes: `withSnoop()` idempotency, webpack pre-loader tagging, Turbopack rules, fixed-port server lifecycle, `snoop init` integration, and production build leak check (exit 0 when clean).

### License

INTERNAL. See `LICENSE` file for details. (Published as `@snoopui/adapter-next@0.1.2` on npm; `0.1.3` built locally but not published due to npm org permissions.)
