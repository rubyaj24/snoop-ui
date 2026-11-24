# @snoopui/snoop-ui

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`snoop-ui` is the unscoped wrapper package that users install to get started with Snoop. It re-exports `@snoopui/core`, exposes `snoop-ui/vite` for Vite integration, provides the `snoop` bin CLI (`scan`, `check`, `init`), and serves as the main entry point for the Snoop ecosystem. Users install `snoop-ui` as a dependency and add the Vite plugin to their `vite.config.ts`.

### Usage

```bash
# Install
npm i -D snoop-ui

# Add plugin to Vite config
import snoop from 'snoop-ui/vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

Then start the dev server and open `/ui`:

```bash
pnpm dev
# Open: http://127.0.0.1:4123/ui
```

### API

- `snoop-ui/vite` - Vite dev plugin (default export)
- `snoop-ui/next` - Next.js App Router adapter (`withSnoop()` HOC)
- `snoop` - CLI command: `scan`, `check`, `init`
- `@snoopui/core` - Core scanner, styles, rules, schemas
- `@snoopui/runtime` - Browser runtime agent
- `@snoopui/scanner` - Component discovery and manifest generation
- `@snoopui/styles` - Style resolver (inline, Tailwind, CSS Modules, global CSS)
- `@snoopui/rules` - Issues engine with rule execution
- `@snoopui/writer` - Write-back: AST edits, diff, undo stack (v1)
- `@snoopui/vite-plugin` / `@snoop-ui/unplugin` - Bundler-agnostic plugin core

### Configuration

Snoop is configured via `snoop.config.ts` at the project root:

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{tsx,jsx}'],
  tokens: ['src/styles/tokens.css'],
  providers: './snoop.providers.tsx',
  tolerance: { px: 1 },
  baseline: '.snoop/baseline.json',
  rules: {
    'token/hardcoded-match': 'warning',
    'token/near-match': 'info',
    'token/undefined-var': 'error',
    'layout/proximity': 'info',
    'style/redundant-rules': 'info',
  },
  layoutProximity: {
    px: 10,
  },
});
```

Available configuration options:

| Option            | Type                                                      | Default                  | Description                         |
| ----------------- | --------------------------------------------------------- | ------------------------ | ----------------------------------- |
| `include`         | `string[]`                                                | `['src/**/*.{tsx,jsx}']` | Globs to scan for components        |
| `tokens`          | `string[]`                                                | `[]`                     | Paths to token CSS files            |
| `providers`       | `string`                                                  | `undefined`              | Custom component providers          |
| `tolerance`       | `{ px: number }`                                          | `{ px: 0 }`              | Measurement tolerance               |
| `layoutProximity` | `{ px: number }`                                          | `{ px: 10 }`             | Proximity tolerance for layout rule |
| `baseline`        | `string`                                                  | `'.snoop/baseline.json'` | Path to baseline JSON               |
| `rules`           | `Record<string, 'off' \| 'info' \| 'warning' \| 'error'>` | `{}`                     | Rule severity configuration         |

### Development

```bash
# Install
pnpm install

# Run typecheck
pnpm typecheck

# Run all checks
pnpm check

# Run tests
pnpm test

# Build
pnpm build

# Lint
pnpm lint

# Format
pnpm format
```

### Build

```bash
pnpm build
```

The package is built with `tsup` and outputs to `dist/`. ESM only, `"type": "module"`.

### Test

```bash
pnpm test     # Run Vitest test suite
pnpm test:watch  # Run tests in watch mode
```

163+ tests pass across the workspace. Tests cover scanner, rules, styles, CLI, and runtime parity.

### License

MIT. See `LICENSE` file for details.
