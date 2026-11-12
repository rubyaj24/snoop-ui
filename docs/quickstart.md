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
  with scan and style warnings underneath.
- **Preview** — your running app in an iframe, so the dashboard and the app
  share one origin.
- **Detail** — props, source location, and render relationships for the
  selected component, plus the measured geometry and computed style of the
  elements it renders. Each style property has a **Source** column with the
  file, line, selector, and whether the match is exact or inferred.

The dashboard stays in sync with the project: the plugin watches your source
files, rescans after a change, and pushes the new manifest over a local
WebSocket bridge. Press **Refresh** to rescan on demand.

## 4. Measure the running app

The plugin adds `data-snoop-src="file:line:col"` to intrinsic JSX elements while
the dev server compiles your source, and loads a small runtime agent into the
app. Open `/ui`, wait for **App connected** in the toolbar, and select a
component:

- **Geometry** lists every rendered element the component owns, with its real
  width, height, and position from the browser. Components that are not on the
  current route show **Not rendered on the current route** instead of a guess.
- **Computed style** shows curated values for the selected element, read from
  the browser's own `getComputedStyle`.
- **Inspect** turns the preview into a picker. Click an element in the app and
  the dashboard selects the component that renders it, and the overlay outlines
  the measured boxes.
- **Open source** opens the component's file and line in your editor when
  `editor` is set in `snoop.config.ts`.

Inspect mode intercepts clicks while it is on, so turn it off to use the app
normally. The tagging transform and the agent only exist in dev; nothing is
written to your source files.

## 5. Scan without the dashboard

```bash
pnpm snoop scan
```

The manifest is written to `.snoop/manifest.json`. Do not create a root
`components.json`; that name belongs to shadcn/ui projects.

## Dev-server endpoints

The plugin adds a small read-only API next to your app. It is useful for
debugging and for other tools:

| Endpoint            | Purpose                                                         |
| ------------------- | --------------------------------------------------------------- |
| `/ui`               | The dashboard shell                                             |
| `/__snoop/session`  | Session token, dashboard path, preview URL, and editor template |
| `/__snoop/manifest` | The current manifest, same shape as the CLI output              |
| `/__snoop/styles`   | Static style index: tokens, CSS rules, inline styles, warnings  |
| `/__snoop/status`   | Scan status, counts, connected agents, and the last scan time   |
| `/__snoop/health`   | Liveness probe                                                  |
| `/__snoop/ws`       | WebSocket bridge: manifest snapshots plus dashboard/agent relay |

Only `GET` and `HEAD` are accepted. The WebSocket bridge validates the request
origin and a per-session token before it sends anything. The dashboard connects
as a `dashboard` role; the runtime agent connects as `agent`. The bridge relays
messages between them and never interprets them.

## Next

- Read [concepts](concepts.md) for the manifest, diagnostics, confidence, and
  baseline model.
- Read [configuration](config.md) for include/exclude rules, tokens, tolerance,
  and the dashboard path.
- Read [troubleshooting](troubleshooting.md) if the dashboard cannot find the
  source for an element.
