# snoop-ui

A local, no-AI inspector for React apps. It scans your project, lists every
component with its real geometry and style sources, flags style problems with
deterministic rules, and serves the result at `/ui` in your Vite dev server.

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
`@snoopui/cli` (`snoop init`, `snoop scan`), and `@snoopui/core`.

Requirements: Node `>=22.18.0`, React 18.3+ or 19, Vite `^6.3.1`, `^7`, or `^8`.
See the [quickstart](https://github.com/rubyaj24/snoop-ui/blob/master/docs/quickstart.md).
