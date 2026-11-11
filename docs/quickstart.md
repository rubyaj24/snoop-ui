# Quickstart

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

The plugin is dev-only: it uses `apply: 'serve'`, so nothing is added to a
production build.

## 3. Start the dev server

```bash
pnpm dev
```

Open `http://localhost:5173/ui`.

The dashboard shows three things:

- **Components** — the tree of exported components from the last static scan,
  with scan warnings underneath.
- **Preview** — your running app in an iframe, so the dashboard and the app
  share one origin.
- **Detail** — props, source location, and render relationships for the
  selected component.

The dashboard stays in sync with the project: the plugin watches your source
files, rescans after a change, and pushes the new manifest over a local
WebSocket bridge. Press **Refresh** to rescan on demand.

Runtime measurement, the overlay, and click-to-source land in M3. The shell
above reports source facts only.

## 4. Scan without the dashboard

```bash
pnpm snoop scan
```

The manifest is written to `.snoop/manifest.json`. Do not create a root
`components.json`; that name belongs to shadcn/ui projects.

## Dev-server endpoints

The plugin adds a small read-only API next to your app. It is useful for
debugging and for other tools:

| Endpoint            | Purpose                                            |
| ------------------- | -------------------------------------------------- |
| `/ui`               | The dashboard shell                                |
| `/__snoop/session`  | Session token, dashboard path, and preview URL     |
| `/__snoop/manifest` | The current manifest, same shape as the CLI output |
| `/__snoop/status`   | Scan status, counts, and the last scan time        |
| `/__snoop/health`   | Liveness probe                                     |
| `/__snoop/ws`       | WebSocket bridge that pushes manifest snapshots    |

Only `GET` and `HEAD` are accepted. The WebSocket bridge validates the request
origin and a per-session token before it sends anything.

## Next

- Read [concepts](concepts.md) for the manifest, diagnostics, confidence, and
  baseline model.
- Read [configuration](config.md) for include/exclude rules, tokens, tolerance,
  and the dashboard path.
- Read [troubleshooting](troubleshooting.md) if the dashboard cannot find the
  source for an element.
