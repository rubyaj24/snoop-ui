# @snoopui/core

[![npm version](https://img.shields.io/npm/v/@snoopui/core)](https://www.npmjs.com/package/@snoopui/core)
[![npm downloads per week](https://img.shields.io/npm/dw/@snoopui/core)](https://www.npmjs.com/package/@snoopui/core)
[![npm downloads per month](https://img.shields.io/npm/dm/@snoopui/core)](https://www.npmjs.com/package/@snoopui/core)
[![total npm downloads](https://img.shields.io/npm/dt/@snoopui/core)](https://www.npmjs.com/package/@snoopui/core)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/@snoopui/core)](https://socket.dev/npm/package/@snoopui/core)

Scanner, style resolver, rules engine, schemas and local server pieces for Snoop.
Every other Snoop package builds on it. Users normally install
[`snoop-ui`](../../snoop-ui/docs/README.md), which re-exports this package.

Runs in Node only (ESM). It uses Node built-ins such as `node:fs` and
`node:crypto`, so never import it from browser code. The browser side lives in
[`@snoopui/runtime`](../../runtime/docs/README.md).

## What it contains

| Area         | Source             | Responsibility                                                                                                      |
| ------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Config       | `src/config.ts`    | `defineConfig`, `findConfigFile`, `loadConfig` for `snoop.config.ts`                                                |
| Scanner      | `src/scanner/`     | Finds exported React components, props, usages, imports and JSX blocks; builds the manifest. Cache: `.snoop/cache/` |
| Styles       | `src/styles/`      | PostCSS parsing, token table, CSS Modules, Tailwind v3/v4 theme, style provenance                                   |
| Rules        | `src/rules/`       | The deterministic rules, plus `computeCascade` and `computeImpactGraph`                                             |
| Diff         | `src/scan/diff.ts` | `diffManifests`, `diffDiagnostics`, `formatDiffMarkdown`                                                            |
| Schemas      | `src/schema/`      | zod schemas for the manifest, diagnostics, styles, config and session; committed JSON Schemas in `schemas/`         |
| Server       | `src/server/`      | Connect middleware, WebSocket bridge, scan service, capabilities, component test runner                             |
| Runtime code | `src/runtime/`     | Protocol types, source tagging, measurement and overlay helpers shared with the browser agent                       |

## Scan a project

```ts
import { scanProject, writeManifest } from '@snoopui/core';

const { manifest, styles, diagnostics, stats } = await scanProject({
  cwd: '/path/to/project',
  cache: false,
});

await writeManifest('/path/to/project/.snoop/manifest.json', manifest);
```

`scanProject(options)` takes one options object: `cwd`, `include`, `exclude`,
`tokens`, `extractCandidate`, `rules`, `aliases`, `cache` and
`resolveCssModules`. A file that cannot be parsed becomes an entry in
`manifest.errors`; it never stops the scan. Manifest output is deterministic:
sorted arrays, POSIX-relative paths and no timestamps.

## Run rules

```ts
import { createRulesEngine, RULE_NAMES } from '@snoopui/core';

const { diagnostics } = createRulesEngine({
  manifest,
  styleIndex: styles,
  config, // a ResolvedConfig, for example from loadConfig()
  // measuredElements: only when the dashboard supplies live measurements
});
```

`createRulesEngine(context, overrides?)` runs every rule. `runMeasuredRules`
runs only the rules that work on measured elements, which a route sweep uses.
`RULE_NAMES` lists the 17 rules:

- Tokens: `token/hardcoded-match`, `token/near-match`, `token/undefined-var`,
  `token/duplicate`, `token/overridden`
- Layout: `layout/proximity`, `layout/zero-size`, `layout/overflow`
- Styles: `style/redundant-rules`, `selector/leak`
- Accessibility: `a11y/contrast`, `a11y/axe`
- Runtime: `render/error`, `console/error`, `image/failed`
- Components: `prop/missing-required`, `component/extract-candidate`

Rules are independent functions; none depends on another rule's output. Severity
and `'off'` come from the `rules` key in `snoop.config.ts`. See the
[rules reference](../../../docs/rules/README.md).

## Cascade, impact and diff

```ts
import { computeCascade, computeImpactGraph, getTokenImpact } from '@snoopui/core';
import { diffManifests, formatDiffMarkdown } from '@snoopui/core/scan/diff.js';
```

These back the Cascade, Impact and Tokens views and the dashboard Diff page.
Cascade and impact code is in `src/rules/{cascade,impact}.ts`.

## Configuration

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{tsx,ts,jsx,js}'],
  tokens: ['src/styles/tokens.css'],
  tolerance: { px: 2 },
  layoutProximity: { px: 10 },
  rules: { 'token/near-match': 'info', 'a11y/axe': 'off' },
  sweep: { routes: ['/'], timeout: 15000 },
  dashboard: { basePath: '/ui' },
});
```

The config is validated with zod (`ConfigSchema`). The full key list is in the
[configuration reference](../../../docs/config.md).

## Entry points

The package `exports` map exposes `.`, `./config.js`, `./scanner/index.js`,
`./server/{http,ws,service}.js`, `./runtime/{tagging,measure,overlay,protocol}.js`,
`./schema/*.js`, `./scan/diff.js`, `./styles/{selector,provenance}.js`,
`./rules/{cascade,impact}.js` and `./schemas/*` (the committed JSON Schemas).

## Development

From the repository root, or inside `packages/core`:

```bash
pnpm build        # tsup
pnpm test         # Vitest
pnpm test:browser # measurement parity against a real Chrome; skips without one
pnpm typecheck
pnpm lint
pnpm schemas      # regenerate schemas/*.v1.json from the zod schemas
pnpm bundle:size
pnpm docs:links
```

The scanner golden manifest is `tests/golden/demo.manifest.json` at the
repository root.

## License

MIT. See [LICENSE](../LICENSE).
