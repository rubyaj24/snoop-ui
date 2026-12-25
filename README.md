<div align=center>
<img width="763" height="237" alt="snoop_banner" src="docs/assets/brand/snoop-banner.png" />
</div>
<br>

[![CI](https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml)
[![Version](https://img.shields.io/badge/version-0.5.0-brightgreen)](https://www.npmjs.com/package/snoop-ui)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**A Storybook that reads your repo directly.** Every exported component in a
left sidebar, the exact component rendered in a center canvas, and its props,
styles, and diagnostics on the right — with live edits and per-component tests.

Snoop is a local, no-AI component workbench for React apps, served at `/ui` from
a dev plugin. No hand-written stories, no telemetry, no outbound network calls.

> **Status: 0.5.0 on npm** — the read-only inspector foundation (scanner,
> measured geometry, style provenance, cascade/impact/diff, usage map, and 17
> deterministic rules) is shipped. The three-pane workbench canvas, edits panel,
> and per-component test runner are the next milestone; see
> [the handbook](handbook.md#1-positioning) for the direction.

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

## What works today (0.5.0)

- Scan a React project into a deterministic component manifest with props and
  usage edges (`snoop scan`, `.snoop/manifest.json`).
- `/ui` with a component tree, `/ui/usage` (dead components, unused exports,
  clusters), states & variants, cascade, impact, and snapshot diff.
- Click-to-source on the live app in an iframe, with DevTools-accurate geometry.
- One style view across inline styles, global CSS, CSS Modules, and Tailwind
  v3/v4, with the winning rule's file and line and `EXTRACTED` / `INFERRED`
  provenance labels.
- 17 deterministic read-only rules with severity, confidence, and a baseline
  that keeps known issues quiet.
- Local-only, dev-only, no AI.

## Where this is going

- **Left / center / right workbench:** repo component catalog, isolated
  component canvas, and properties panel.
- **Edits panel:** live prop overrides and class/style previews, followed by
  opt-in source write-back with preview diff, undo, and stale-file checks.
- **Per-component tests:** Snoop diagnostics for the selected component plus
  the project's own Vitest/Jest tests filtered to its file.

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
