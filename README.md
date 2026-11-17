<div align=center>
<img width="763" height="237" alt="snoop_banner" src="docs/assets/brand/snoop-banner.png" />
</div>
<br>

[![Tests](https://img.shields.io/badge/tests-163-passing-green)](https://github.com/rubyaj24/snoop-ui/actions?query=workflow%3Atest)
[![pnpm check](https://img.shields.io/badge/pnpm%20check-passing-brightgreen)](https://github.com/rubyaj24/snoop-ui/actions?query=workflow%3A%22pnpm+check%22)
[![Version](https://img.shields.io/badge/version-0.1.1-brightgreen)](https://www.npmjs.com/package/@snoopui/adapter-next)

**Swagger UI for your React components.** Install it, open `/ui`, and see what
you shipped and what is wrong with it.

Snoop is a local, no-AI inspector for React apps. It scans a project, lists every
component with its real geometry and style sources, flags style problems with
deterministic rules, and serves the result from a Vite dev plugin.

> **Status: pre-release (0.1.1).** Snoop supports a plain Vite + React
> single-page app (one `index.html`) and, via `snoop-ui/next`, Next.js
> `^15.0.0 || ^16.0.0` (App Router, dev only). Remix / React Router and TanStack
> Start are not supported yet.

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

## What the MVP will do

- Scan a React project and build a deterministic component manifest.
- Serve `/ui` with a component tree, geometry, and style provenance.
- Measure real boxes and matched CSS in the running app.
- Jump from a click in the app to the component that rendered the element.
- Flag token matches, near matches, and undefined CSS variables with severity
  and confidence.
- Keep known issues quiet with a baseline.
- Stay local: no telemetry, no network calls, no AI.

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
