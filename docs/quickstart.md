# Quickstart

## Requirements

- Node `>=22.18.0`
- React `^18.3.0` or `^19.0.0`
- Vite `^6.3.1`, `^7.0.0`, or `^8.0.0`
- Tailwind CSS `^3.4.0` or `^4.0.0` (optional)

On Vite 6 or 7, use `@vitejs/plugin-react` 5; version 6 needs Vite 8.
Which versions CI tests is listed in [Supported versions](supported-versions.md).

If install or startup fails, see [Troubleshooting](troubleshooting.md).

## 1. Install

```bash
npm i -D snoop-ui
# or: pnpm add -D snoop-ui
```

`snoop-ui` brings the Vite plugin, the dashboard, the runtime agent, and the
`snoop` command. The scoped packages it depends on (`@snoopui/adapter-vite`,
`@snoopui/cli`, `@snoopui/core`) can also be installed directly.

## 2. Add the plugin

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

The plugin is dev-only: it uses `apply: 'serve'`, so nothing is added to a
production build.

## 3. Start the dev server

```bash
pnpm dev
```

Open `http://localhost:5173/ui`.

### Dashboard Overview

The dashboard shows four panels:

- **Explorer (left)** — Component tree with search, issue counts, and foundations section
- **Preview (center)** — Your running app in an iframe with measurement overlays
- **Detail (right)** — Props, source location, geometry, and computed style with provenance
- **Issues (far right)** — Diagnostics with severity, confidence, and suggested fixes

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

### Preview with Measurements

The preview includes a 32px grid overlay, margin/padding/gap measurements, and
inline issue markers. Toggle **Box model** to see margins, borders, and padding.
Toggle **Skeleton** to view structure-only wireframes.

![Select Card](/docs/assets/motion/select-card.gif)
_Click a card to select it and see its measurements_

![Inspect Gap](/docs/assets/motion/inspect-gap.gif)
_Click a gap to inspect the spacing and see near-match diagnostics_

![Box Model Toggle](/docs/assets/motion/box-model-toggle.gif)
_Toggle Box Model to see margins, borders, and padding_

![Skeleton Toggle](/docs/assets/motion/skeleton-toggle.gif)
_Toggle Skeleton to view structure-only wireframes_

Inspect mode intercepts clicks while it is on, so turn it off to use the app
normally. The tagging transform and the agent only exist in dev; nothing is
written to your source files.

### Detail Panel

The detail panel shows:

- **Props** with types, required flags, and defaults
- **Geometry** — measured dimensions from the runtime agent
- **Computed style** — each property with source file, line, and confidence
- **Relationships** — what this component renders and what renders it

### Issues Panel

Each issue shows severity, confidence, source location, and a suggested fix
when available. Three MVP rules:

- **Hardcoded token match** — Exact match to a design token
- **Near token match** — Length within tolerance of a token
- **Undefined CSS variable** — Unknown var with did-you-mean suggestion

## 5. Scan without the dashboard

```bash
pnpm snoop scan
```

The manifest is written to `.snoop/manifest.json`. Do not create a root
`components.json`; that name belongs to shadcn/ui projects.

## Dev-server endpoints

The plugin adds a small read-only API next to your app. It is useful for
debugging and for other tools:

| Endpoint               | Purpose                                                                         |
| ---------------------- | ------------------------------------------------------------------------------- |
| `/ui`                  | The dashboard shell                                                             |
| `/__snoop/session`     | Session token, dashboard path, preview URL, and editor template                 |
| `/__snoop/manifest`    | The current manifest, same shape as the CLI output                              |
| `/__snoop/styles`      | Static style index: tokens, CSS rules, inline styles, warnings                  |
| `/__snoop/status`      | Scan status, counts, connected agents, and the last scan time                   |
| `/__snoop/health`      | Liveness probe                                                                  |
| `/__snoop/ws`          | WebSocket bridge: manifest snapshots plus dashboard/agent relay                 |
| `/__snoop/canvas.html` | Isolated component canvas (Vite adapter), selected by `?component=<id>`         |
| `/__snoop/tests`       | `?component=<id>` with session token: Snoop diagnostics and Vitest/Jest results |
| `/__snoop/stories`     | `?component=<id>&story=<id>` with session token: the literal args of one story  |

`/__snoop/session` reports `canvas: true` on Vite. On Next.js it reports
`canvas: false` plus `canvasUrl` (for example
`http://localhost:3000/snoop-canvas`) once `snoop init` has added the dev-only
canvas route; the Canvas tab then loads that page. Without either, `/ui` starts
in live app inspector mode and disables the Canvas tab rather than loading a
missing endpoint.

The `/__snoop/tests` endpoint is same-origin and requires the `x-snoop-token`
header from `/__snoop/session`. It selects the project's Vitest or Jest binary
and only the test files matching the component by filename or relative import.
The workspace is never modified: JSON reports are written to a temporary
directory outside the project and deleted after the run.

Only `GET` and `HEAD` are accepted (plus `POST` on `/__snoop/measured`). The WebSocket bridge validates the request
origin and a per-session token before it sends anything. The dashboard connects
as a `dashboard` role; the runtime agent connects as `agent`. The bridge relays
messages between them and never interprets them.

## Next

- Read [UI Reference](ui-reference.md) for the complete dashboard component guide
- Read [concepts](concepts.md) for the manifest, diagnostics, confidence, and
  baseline model.
- Read [configuration](config.md) for include/exclude rules, tokens, tolerance,
  and the dashboard path.
- Read [troubleshooting](troubleshooting.md) if the dashboard cannot find the
  source for an element.
