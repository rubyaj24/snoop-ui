# snoop-ui

[![npm version](https://img.shields.io/npm/v/snoop-ui)](https://www.npmjs.com/package/snoop-ui)
[![npm downloads per week](https://img.shields.io/npm/dw/snoop-ui)](https://www.npmjs.com/package/snoop-ui)
[![npm downloads per month](https://img.shields.io/npm/dm/snoop-ui)](https://www.npmjs.com/package/snoop-ui)
[![total npm downloads](https://img.shields.io/npm/dt/snoop-ui)](https://www.npmjs.com/package/snoop-ui)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/snoop-ui)](https://socket.dev/npm/package/snoop-ui)

[![snoop-ui daily npm downloads](https://raw.githubusercontent.com/rubyaj24/snoop-ui/stats/downloads.svg)](https://npm-stat.com/charts.html?package=snoop-ui)

A local-first React component workbench. It scans your project, lists every
exported component, renders a selected component in isolation, shows its props,
measured geometry and style sources, flags style problems with deterministic
rules, and runs the project's related tests. It is served at `/ui` from your Vite
dev server (or a local Snoop server for Next.js).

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

Start the dev server and open `http://localhost:5173/ui`. The plugin is
dev-only, so nothing is added to a production build.

This package bundles `@snoopui/adapter-vite` (plugin and dashboard),
`@snoopui/adapter-next` (`snoop-ui/next`), `@snoopui/cli` (`snoop init`,
`snoop scan`), and `@snoopui/core`.

Requirements: Node `>=22.18.0`, React 18.3+ or 19, Vite `^6.3.1`, `^7`, or `^8`
(or Next.js `^15` or `^16`).
See the [quickstart](https://github.com/rubyaj24/snoop-ui/blob/master/docs/quickstart.md).
