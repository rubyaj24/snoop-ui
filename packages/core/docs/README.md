# @snoopui/core

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/core` is the core package containing the shared types, schema validation, event bus, scanner, styles resolver, and rules engine. It is the heart of Snoop's analysis pipeline: it takes source code, discovers components, resolves styles, and emits diagnostics. This package does not run in the browser and has no Node built-in dependencies.

### Usage

```ts
import { scanProject } from '@snoopui/core';

// Scan a project and get the manifest
const { manifest } = await scanProject({
  cwd: '/path/to/project',
  cache: false,
});

// Access the rules engine
import { createRulesEngine, RULE_NAMES } from '@snoopui/core';

const rulesResult = createRulesEngine({
  manifest,
  styleIndex,
  config,
  measuredElements,
});
```

### API

**Main Exports:**

| Export                       | Description                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scanProject(cwd, options)`  | Scans a React project and returns the manifest                                                                                                           |
| `createRulesEngine(context)` | Creates a rules engine instance                                                                                                                          |
| `RULE_NAMES`                 | `('token/hardcoded-match' \| 'token/near-match' \| 'token/undefined-var' \| 'layout/proximity' \| 'style/redundant-rules')[]` — all available rule names |
| `ManifestSchema`             | Zod schema for validating the manifest format                                                                                                            |
| `DiagnosticsSchema`          | Zod schema for validating diagnostics                                                                                                                    |
| `StyleIndexSchema`           | Zod schema for the style index                                                                                                                           |
| `ConfigSchema`               | Zod schema for `snoop.config.ts`                                                                                                                         |

**Rule Names (from `RULE_NAMES`):**

```ts
[
  'token/hardcoded-match',
  'token/near-match',
  'token/undefined-var',
  'layout/proximity',
  'style/redundant-rules',
];
```

**Scanner Exports:**

```ts
import { scanProject, writeManifest } from '@snoopui/core/scan';
// writeManifest writes manifest to .snoop/manifest.json
```

**Styles Exports:**

```ts
import { resolveConfig } from '@snoopui/styles';
// Resolves Tailwind v3 config or CSS @theme values
```

**Config Exports:**

```ts
import { defineConfig } from 'snoop-ui';
// Define the project-wide Snoop configuration
```

### Configuration

Configuration is validated with Zod (`zod` 4.6.x). The config schema supports:

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{tsx,jsx}'],
  tokens: ['src/styles/tokens.css'],
  providers: './snoop.providers.tsx',
  tolerance: { px: 1 },
  baseline: '.snoop/baseline.json',
  layoutProximity: { px: 10 },
  rules: {
    'token/hardcoded-match': 'warning',
    'token/near-match': 'info',
    'token/undefined-var': 'error',
    'layout/proximity': 'info',
    'style/redundant-rules': 'info',
  },
});
```

**Schema Validation:**

All external input is validated with Zod. The schema uses `z.toJSONSchema()` for committed JSON Schemas. Invalid config is rejected with plain-language errors linking to troubleshooting entries.

### Development

```bash
# Install
pnpm install

# Build
pnpm build   # tsup build, outputs to dist/

# Typecheck
pnpm typecheck  # Run TypeScript compiler

# Lint
pnpm lint     # ESLint check

# Format
pnpm format   # Prettier check

# Tests
pnpm test     # Vitest test suite (121+ core tests)
pnpm test:watch  # Watch mode
```

### Build

```bash
pnpm build
```

Built with `tsup` for Node entries. Outputs:

- `dist/index.js` — main entry (ESM)
- `dist/index.d.ts` — TypeScript declarations
- `dist/schema/` — JSON Schemas (manifest, diagnostics, config, styles)

### Test

```bash
pnpm test     # 121+ Vitest tests
pnpm typecheck  # TypeScript strict mode
pnpm lint     # ESLint with @typescript-eslint
pnpm format   # Prettier
```

Test coverage includes: scanner golden files, resolver fixtures (Tailwind v3/v4), schema validation, rule correctness, and snapshot stability.

### License

MIT. See `LICENSE` file for details.
