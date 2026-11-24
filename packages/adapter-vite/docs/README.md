# @snoopui/adapter-vite

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/adapter-vite` provides the Vite dev plugin integration for Snoop. It is the primary entry point for Vite-based React projects. The plugin injects the `data-snoop-src` tagging transform, starts the Snoop server on `127.0.0.1:4123`, and bridges the browser runtime agent to the dashboard.

### Usage

```ts
// vite.config.ts
import snoop from 'snoop-ui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

After running `pnpm dev`, open `http://127.0.0.1:4123/ui` to access the dashboard.

### API

**Default Export:**

```ts
import snoop from 'snoop-ui/vite';
// or: import { snoop } from 'snoop-ui/vite';
```

**Plugin Options:**

```ts
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [
    snoop({
      // Plugin options (all optional)
      agentUrl: 'http://127.0.0.1:4123', // Custom agent URL
      configFile: './snoop.config.ts', // Config file path
    }),
  ],
});
```

**Plugin Lifecycle:**

1. **`config`** - Vite config hook, reads `snoop.config.ts`
2. **`transformIndexHtml`** - Injects the agent module into `index.html`
3. **`postWrite`** - (Internal) Writes server bundle
4. **`server`** - Starts Connect server + WebSocket on port 4123
5. **`resolve`** - (Internal) Resolves absolute URLs for the agent

### Configuration

The plugin reads `snoop.config.ts` from the project root automatically. If no config file exists, sensible defaults are used.

**Plugin Configuration Options:**

| Option          | Type       | Default                   | Description               |
| --------------- | ---------- | ------------------------- | ------------------------- |
| `agentUrl`      | `string`   | `'http://127.0.0.1:4123'` | WebSocket server URL      |
| `configFile`    | `string`   | `'snoop.config.ts'`       | Path to config file       |
| `serverPort`    | `number`   | `4123`                    | Snoop server port         |
| `hostAllowlist` | `string[]` | `['127.0.0.1']`           | Allowed WebSocket origins |

**`snoop.config.ts` is read and merged with plugin options.**

### Development

```bash
# Install
pnpm install

# Build the adapter
pnpm build:adapter-vite  # or: pnpm --filter @snoopui/adapter-vite run build

# Development workflow
pnpm dev  # Starts Vite + Snoop server

# Run tests
pnpm test   # Vitest test suite

# Lint
pnpm lint

# Format
pnpm format
```

### Build

```bash
pnpm build:adapter-vite
```

Built with `tsup`:

- Entry: `src/index.ts`
- Configures Vite plugin with `apply: 'serve'`
- Ensures no Snoop code appears in production output
- HMR hot-reload compatible

### Test

```bash
pnpm test     # Vitest tests for plugin hooks, loader, server
pnpm test:browser  # Runtime parity tests
```

Test coverage includes: plugin hook execution order, `data-snoop-src` tagging, server lifecycle, WebSocket bridge, loader transform (intrinsic components, JSX elements), and production leak check.

### License

MIT. See `LICENSE` file for details.
