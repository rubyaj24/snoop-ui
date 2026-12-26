<div align=center>
<img width="763" height="237" alt="snoop_banner" src="docs/assets/brand/snoop-banner.png" />
</div>
<br>

[![CI](https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.5.0-brightgreen)](https://www.npmjs.com/package/snoop-ui)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**A Storybook that reads your repo directly.** Every exported component in a
left sidebar, the exact component rendered in a center canvas, and its props,
styles, and diagnostics on the right — with per-component tests, and live edits
coming next.

Snoop is a local, no-AI component workbench for React apps, served at `/ui` from
a dev plugin. No hand-written stories, no telemetry, no outbound network calls.

> **Status:** 0.5.0 is published on npm with the read-only inspector foundation.
> On top of it, the three-pane workbench (CW-1) and per-component test runner
> (CW-3) are implemented in this repo: isolated canvas on Vite, app inspector on
> Next.js, and a Tests tab that runs Snoop diagnostics plus the project's own
> Vitest/Jest tests. Prop overrides / source write-back (CW-2) and isolation
> hardening (CW-4) are the remaining work; see [the plan](#plan) and
> [the handbook](handbook.md#1-positioning).

## Install

```bash
npm i -D snoop-ui
```

```ts
// vite.config.ts
import snoop from 'snoop-ui/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [snoop(), react()] });
```

Start the dev server and open `/ui`.

For Next.js, wrap your config instead (see [Next.js adapter](docs/nextjs-adapter.md)):

```ts
// next.config.ts
import { withSnoop } from 'snoop-ui/next';

export default withSnoop({});
```

Supported versions:

- Node `>=22.18.0`
- React `^18.3.0 || ^19.0.0`
- Vite `^6.3.1 || ^7.0.0 || ^8.0.0` (use `@vitejs/plugin-react` 5 on Vite 6 and 7)
- Next.js `^15.0.0 || ^16.0.0` (optional, via `snoop-ui/next`)
- Tailwind CSS `^3.4.0 || ^4.0.0` (optional)

If install or startup fails, see [Troubleshooting](docs/troubleshooting.md).

## Philosophy

Seven rules guide every change:

1. **Accuracy before breadth.** Measured values must match browser DevTools.
   One wrong number is worse than ten missing features.
2. **Calm by default.** Few, actionable diagnostics with severity and confidence.
   A baseline keeps a first scan from becoming noise.
3. **Local-first and no AI.** No telemetry, analytics, or outbound network calls
   at install time or runtime.
4. **Dev-only.** The Vite plugin uses `apply: 'serve'`; no Snoop code or source
   tags reach a production build.
5. **One schema everywhere.** The dashboard, CLI, and CI read the same manifest
   and diagnostic formats.
6. **Small, boring dependencies.** Prefer widely used, permissively licensed
   packages, and enforce runtime/dashboard bundle budgets.
7. **Safe writes.** Snoop writes only under `.snoop/` by default. Workbench
   edits are opt-in and user-triggered: previews first, and any future source
   write-back must show a diff, undo byte-for-byte, refuse stale files, warn on
   a dirty git tree, and never run in a production build.

## What works today

**Three-pane workbench (`/ui`, CW-1)**

- **Left:** every exported component found in the repo, searchable, with usage
  and dead-code status; plus `/ui/usage` for dead components, unused exports,
  and clusters.
- **Center:** the selected component rendered in isolation on Vite, from its
  manifest source location with Vite's own transform pipeline (source tags,
  CSS Modules, and Tailwind included). Switch to **App** mode for the whole-app
  iframe inspector, click-to-source, route sweeps, and in-context debugging.
  On Next.js, the dashboard starts in App mode; isolated canvas is Vite-only.
- **Right:** declared props, runtime values, measured geometry and style
  provenance, states & variants, cascade, impact ("affects N places"), and a
  snapshot diff.

**Per-component tests (CW-3)**

- **Tests** tab shows Snoop diagnostics for the selected component alongside
  the project's Vitest or Jest tests filtered by filename or relative import.
- Runs the project's local runner with an argument array (never a shell), keeps
  JSON reports in a temp directory outside the project, and kills timed-out
  runs. The `/__snoop/tests` endpoint is same-origin and session-token gated.

**Read-only inspector foundation (0.5.0)**

- Deterministic scanner and `snoop scan` → `.snoop/manifest.json` (no root
  `components.json`), with content-hash caching and per-file error recovery.
- DevTools-accurate runtime measurement, labelled geometry skeletons, overlay,
  and click-to-source.
- One style resolver across inline styles, global CSS, CSS Modules, and
  Tailwind v3/v4, with the winning rule's file and line and `EXTRACTED` /
  `INFERRED` provenance labels.
- 17 deterministic rules with severity, confidence, and a baseline that keeps
  known issues quiet.
- `snoop init` and `snoop scan`; Markdown docs with relative-link checking.

## Plan

Work proceeds in reviewable milestone slices (details in [AGENTS.md](AGENTS.md#2-current-status)
and [handbook.md](handbook.md#scope-by-release)):

- **CW-1 — Three-pane `/ui`:** implemented.
- **CW-2 — Edits & prop overrides:** declared-prop controls, live class/style
  overrides previewed before they affect anything, then opt-in source write-back
  with preview diff, byte-for-byte undo, stale-file refusal, and a dirty-git
  warning.
- **CW-3 — Per-component tests:** implemented.
- **CW-4 — Isolation & release hardening:** config-driven providers and fixtures,
  responsive and theme controls, Vite/Next parity for the canvas, and
  performance and bundle gates.

## Documentation

- [Documentation index](docs/README.md)
- [Quickstart](docs/quickstart.md)
- [Concepts](docs/concepts.md)
- [Product and strategy handbook](handbook.md)
- [Engineering instructions for agents](AGENTS.md)

## Development

```bash
pnpm install
pnpm check
```

Individual commands:

```bash
pnpm build
pnpm test
pnpm typecheck
pnpm lint
pnpm docs:links
pnpm pack:smoke
```

Snoop is released under the [MIT license](LICENSE). See [CONTRIBUTING.md](CONTRIBUTING.md).
