# @snoopui/unplugin

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/unplugin` provides the bundler-agnostic core for Snoop. It contains the shared transform, hooks, and plugin logic that can be used by Vite, webpack, Rspack, and esbuild integrations. The Vite adapter (`@snoopui/adapter-vite`) and Next.js adapter (`@snoopui/adapter-next`) both depend on this package's core functionality.

### Overview

The unplugin package is the foundation that all other Snoop adapters build upon. It contains:

- **`transform`** - The JSX tagging transform that adds `data-snoop-src` attributes
- **`hooks`** - Common hooks for component detection and style tracking
- **`plugin`** - Plugin factory for different bundlers
- **`runtime`** - Shared runtime agent configuration
- **`styles`** - Style resolution utilities (Tailwind v3/v4, CSS Modules, global CSS)

### Usage

```ts
// Core usage (low-level, for custom bundler integrations):
import { createTransform } from '@snoopui/unplugin';

const transform = createTransform({
  // Transform options
});

// For Vite, use the adapter instead:
// import snoop from 'snoop-ui/vite';

// For Next.js, use the Next adapter:
// import { withSnoop } from 'snoop-ui/next';
```

### API

**Main Exports:**

| Export                      | Description                                                   |
| --------------------------- | ------------------------------------------------------------- |
| `createTransform(options)`  | Creates a JSX transform that adds `data-snoop-src` attributes |
| `createPlugin(bundler)`     | Creates a bundler-specific plugin (Vite, webpack, etc.)       |
| `createRuntimeConfig()`     | Creates the runtime agent configuration                       |
| `resolveTailwindV3(config)` | Resolves Tailwind v3 theme values                             |
| `resolveTailwindV4(css)`    | Resolves Tailwind v4 `@theme` values                          |
| `RULE_NAMES`                | All available rule names                                      |

**Transform Options:**

```ts
import { createTransform } from '@snoopui/unplugin';

const transform = createTransform({
  debug: false, // Enable debug logging
  tagAttribute: 'data-snoop-src', // Custom data attribute name
});
```

**Plugin Factory:**

```ts
import { createPlugin } from '@snoopui/unplugin';

const vitePlugin = createPlugin('vite');
// Returns a Vite plugin compatible with `import snoop from 'snoop-ui/vite'`
```

**Rule Names:**

```ts
[
  'token/hardcoded-match',
  'token/near-match',
  'token/undefined-var',
  'layout/proximity',
  'style/redundant-rules',
];
```

### Development

```bash
# Install
pnpm install

# Build
pnpm build   # tsup, outputs to dist/

# Tests
pnpm test     # Vitest test suite for transform and hooks

# Lint
pnpm lint

# Format
pnpm format
```

### Build

```bash
pnpm build
```

Built with `tsup`:

- Entry: `src/index.ts`
- Outputs to `dist/`
- ESM format
- Declarations included

The package is **bundler-agnostic**: the same core logic powers `@snoopui/adapter-vite` and `@snoopui/adapter-next` (and would power webpack/Rspack/esbuild adapters in the future).

### Test

```bash
pnpm test     # Vitest tests for transform, hooks, plugin factory
pnpm typecheck  # TypeScript checking
```

Test coverage includes: JSX element tagging, intrinsic component handling, `data-snoop-src` attribute format, transform round-trip, and hook correctness.

### License

MIT. See `LICENSE` file for details.
