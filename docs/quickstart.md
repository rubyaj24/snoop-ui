# Quickstart

> **Available from M2.** This page is the acceptance target for the first
> installable build. The commands below are exercised by the quickstart e2e job
> once `/ui` exists.

## 1. Install

```bash
pnpm add -D snoop-ui
```

## 2. Add the plugin

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [react(), snoop()],
});
```

## 3. Start the dev server

```bash
pnpm dev
```

Open `http://localhost:5173/ui`.

The dashboard embeds the app in an iframe and measures the rendered elements. If
your app blocks framing, use the pop-out mode from the dashboard.

## 4. Scan without the dashboard

```bash
pnpm snoop scan
```

The manifest is written to `.snoop/manifest.json`. Do not create a root
`components.json`; that name belongs to shadcn/ui projects.

## Next

- Read [concepts](concepts.md) for the manifest, diagnostics, confidence, and
  baseline model.
- Read [configuration](config.md) for include/exclude rules, tokens, tolerance,
  and the dashboard path.
- Read [troubleshooting](troubleshooting.md) if the dashboard cannot find the
  source for an element.
