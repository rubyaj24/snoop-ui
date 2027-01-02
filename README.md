# Snoop

<div align="center">
  <img width="720" alt="Snoop banner" src="docs/assets/brand/snoop-logo-banner.png" />
</div>

<p align="center">
  <strong>Explore the components you already have. Inspect how they actually render.</strong>
</p>

<p align="center">
  A local-first React component workbench that turns an existing repository into an explorable UI workspace.
</p>

<p align="center">
  <a href="https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml"><img src="https://github.com/rubyaj24/snoop-ui/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/snoop-ui"><img src="https://img.shields.io/npm/v/snoop-ui" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/snoop-ui"><img src="https://img.shields.io/npm/dw/snoop-ui" alt="npm downloads per week" /></a>
  <a href="https://www.npmjs.com/package/snoop-ui"><img src="https://img.shields.io/npm/dm/snoop-ui" alt="npm downloads per month" /></a>
  <a href="https://www.npmjs.com/package/snoop-ui"><img src="https://img.shields.io/npm/dt/snoop-ui" alt="total npm downloads" /></a>
  <a href="https://socket.dev/npm/package/snoop-ui"><img src="https://badge.socket.dev/npm/package/snoop-ui" alt="Socket supply-chain security" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://npm-stat.com/charts.html?package=snoop-ui"><img src="https://raw.githubusercontent.com/rubyaj24/snoop-ui/stats/downloads.svg" alt="snoop-ui daily npm downloads" width="720" /></a>
</p>

Snoop is a development-time workbench for React applications. Install it in a
project, open `/ui`, and explore the components discovered from your source
code. Select a component, inspect its usages and rendered instances, view its
styles and measurements, and run relevant diagnostics and project tests.

**No hand-written stories are required for Snoop's repository-derived component
catalog.** Storybook can still be used alongside Snoop when a project already
has stories or needs a dedicated story-driven workflow.

> **Current status — 0.6.5 (`next` branch: 0.7 work in progress):** the repository includes the three-pane workspace,
> component and usage exploration, an isolated component canvas on Vite, a
> whole-app inspector for Vite and Next.js, component-level diagnostics and
> Vitest/Jest test integration. On Next.js the isolated canvas is a dev-only
> route that `snoop init` adds. Snoop is React-focused and development-only. See
> [current capabilities and limitations](#current-capabilities-and-limitations).

**Contents:** [Screenshots](#screenshots) · [Install](#install) ·
[Why Snoop?](#why-snoop) · [What Snoop provides](#what-snoop-provides) ·
[How Snoop compares](#how-snoop-compares) ·
[Current capabilities and limitations](#current-capabilities-and-limitations) ·
[How it works](#how-it-works) · [Design principles](#design-principles) ·
[Roadmap](#roadmap) · [Development](#development)

---

## Screenshots

Captured from `examples/demo-vite` running at `/ui`. The demos are a small
"Snoop Social" app with built-in findings to explore.

### Workbench

Component catalog on the left, the selected component on the canvas with
source-tagged overlays, and its properties and runtime values on the right.

![Snoop workbench showing the component catalog, canvas and properties panel](docs/assets/screenshots/workbench.png)

### One component, in detail

The `Card` component selected in the catalog.

**Props.** Declared props with their types, required/optional status and
defaults, plus the measured runtime values of the rendered element.

![Card props: declared props with types and defaults, and measured runtime values](docs/assets/screenshots/component-props.png)

**Styles.** Box model and each winning declaration with its source file and
line, whether it is a token or a hardcoded value, and how many places it
affects.

![Card styles: box model and style provenance with file and line](docs/assets/screenshots/component-styles.png)

**Quality.** Diagnostics for this component, each with severity, source
location and a suggested replacement.

![Card quality: diagnostics with severity and suggested fixes](docs/assets/screenshots/component-quality.png)

### Usage map

Shared, single-use and not-rendered components, with dead components and unused
exports.

![Snoop usage map grouping components by how they are rendered](docs/assets/screenshots/usage.png)

---

## Install

Requirements:

- Node.js `>=22.18.0`
- React `^18.3.0 || ^19.0.0`
- Vite `^6.3.1 || ^7.0.0 || ^8.0.0` for the Vite integration
- Next.js `^15.0.0 || ^16.0.0` for the Next.js adapter
- Tailwind CSS `^3.4.0 || ^4.0.0` is optional

Which of these versions CI tests is listed in
[Supported versions](docs/supported-versions.md).

Install the package:

```bash
npm install -D snoop-ui
```

**Release channels:** `latest` is the stable release. Prereleases of the next minor version are published under `alpha`: `npm install -D snoop-ui@alpha`.

**0.7.0-alpha.0** (`npm install -D snoop-ui@alpha`) adds, on top of 0.6.5:
`isolation.providers` and fixtures for the isolated canvas, prop controls and a
variant switcher, Storybook story discovery (no Storybook install needed),
reproducible states with Compare states and saved scenarios, applied baselines
(`snoop scan --update-baseline`), the isolated canvas and same-origin `/ui` on
Next.js, and dashboard views that load on demand. It does not include source
write-back or the Edits tab, or the canvas polish; those are planned for later
alpha releases. Alpha releases can change between versions.

### Vite

Add the Snoop plugin to your Vite configuration:

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import snoop from 'snoop-ui/vite';

export default defineConfig({
  plugins: [snoop(), react()],
});
```

Start your normal development server and open the Snoop dashboard at
`http://localhost:5173/ui` (use your configured Vite port).

### Next.js

See the complete [Next.js adapter guide](docs/nextjs-adapter.md). The Next.js
integration requires its development instrumentation setup; follow the guide
rather than only wrapping `next.config.ts`.

### Scan without opening the workspace

```bash
npx snoop init
npx snoop scan
```

The scan manifest is written to `.snoop/manifest.json` by default.

For detailed setup, configuration and troubleshooting, start with the
[Quickstart](docs/quickstart.md).

---

## Why Snoop?

As an application grows, its UI knowledge gets scattered across source files,
imports, CSS, routes, runtime state and test suites.

A developer trying to understand an unfamiliar codebase often has to:

- Search for a component definition and then find all its usages.
- Start the application and navigate to a route where the component appears.
- Inspect the browser to understand its actual dimensions and computed styles.
- Trace a visual value back through utility classes, CSS Modules or global CSS.
- Find the tests related to the component.
- Work out whether a component is unused, duplicated or simply not rendered on
  the current route.

Snoop brings those activities into one local workspace.

It is designed especially for developers **working in an existing React
repository**: understanding what is already there, diagnosing visual issues,
and exploring component behavior without first writing a collection of stories
or moving to a separate hosted service.

### The idea

- **Discover** — build a component catalog from the repository.
- **Navigate** — move between component definitions, source usages and rendered
  instances.
- **Inspect** — see actual browser measurements and computed styles with source
  provenance where available.
- **Test** — view Snoop findings and run the project's relevant Vitest/Jest
  tests.
- **Understand** — use usage relationships, dead-code candidates, cascade and
  token-impact information to investigate the existing UI.

Snoop is not intended to replace your editor, browser DevTools, test runner or
Storybook. It connects useful parts of those workflows around the codebase you
already have.

---

## What Snoop provides

### Repository-derived component workbench

The Explorer discovers components from scanned source files and lets you search
and select them. Usage information helps distinguish a component that is
referenced from one that has no known static usage.

- Component catalog and search.
- Component usage relationships and JSX call sites.
- Dead-component and unused-export candidates.
- Source locations and editor links when configured.
- Usage map at `/ui/usage`.

Static analysis cannot prove that a component is never used in every possible
runtime scenario. Dynamic imports, runtime registration and other indirect
patterns can affect usage detection, so dead-code results should be treated as
**candidates**, not proof.

### Visual workspace

Snoop provides two ways to inspect the UI:

- **Canvas mode:** render the selected component in isolation. Available with
  the Vite adapter, and on Next.js after `snoop init` adds the dev-only canvas
  route (client components).
- **App mode:** inspect the running application in its development preview,
  select rendered elements, inspect measurements and navigate routes.

The workspace includes a selection/inspection workflow, box-model overlays,
skeleton information, viewport controls and component details. Only elements
that actually render can be measured; a component absent from the current route
is reported as not rendered rather than assigned invented dimensions.

### Runtime and style inspection

- Element geometry measured in the browser.
- Computed styles from browser CSSOM.
- Style provenance for supported inline styles, global CSS, CSS Modules and
  Tailwind CSS v3/v4.
- Source file and line information when the resolver can establish it.
- Cascade and token-impact views.
- Explicit provenance/confidence distinctions where a source cannot be
  established exactly.

### Diagnostics and tests

- Deterministic UI and style diagnostics with severity and confidence.
- Baselines (`snoop scan --update-baseline`, stored in `.snoop/baseline.json`) to
  keep known findings from overwhelming subsequent scans; the dashboard header
  shows how many are hidden.
- Snoop diagnostics associated with the selected component.
- The project's Vitest or Jest tests filtered by component file or relative
  import, where supported.
- Test execution through a same-origin, session-token-protected endpoint.

Snoop orchestrates the project's test runner; it does not replace Vitest or
Jest. Test availability depends on the project's installed and detectable
runner.

### Local development integration

- Dev-only Vite plugin.
- Next.js adapter for supported development workflows. It loads the project's
  `snoop.config.ts` settings for scanning, rules, route sweeps and editor
  integration.
- TypeScript/JavaScript import-alias resolution using `paths` and `baseUrl`,
  including supported extended tsconfig files.
- CLI commands for initialization and scanning.
- Local manifest and runtime communication.
- Source watching and refresh during development.

---

## How Snoop compares

Snoop overlaps with several tools, but they solve different parts of the
frontend workflow. They can complement one another.

| Tool                                                                       | Primarily designed for                                                                                                                                                 | Where it differs from Snoop                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [**Storybook**](https://storybook.js.org/)                                 | Building, documenting and testing components and pages in isolation through stories, controls and its testing/documentation ecosystem.                                 | Snoop derives its initial component catalog from the repository and adds runtime geometry, style provenance, usage analysis and diagnostics. Storybook remains stronger when teams need carefully authored stories, documentation and story-based workflows. |
| [**Onlook**](https://onlook.ai/)                                           | A local-first desktop visual editor for existing React codebases, with direct code synchronization, visual styling, responsive tools and AI-assisted design workflows. | Snoop currently emphasizes repository discovery, inspection, measurements, style provenance and diagnostics inside the project's development workflow. It is not yet a full visual source editor.                                                            |
| [**React Developer Tools**](https://react.dev/learn/react-developer-tools) | Inspecting the live React component tree, editing props/state and profiling performance in a running application.                                                      | Snoop adds repository-derived component inventory, source usage relationships, CSS/style provenance and codebase diagnostics. React DevTools remains the dedicated tool for React runtime internals and profiling.                                           |
| [**Browser DevTools**](https://developer.chrome.com/docs/devtools/)        | Inspecting the live DOM, computed CSS, network, performance and browser execution.                                                                                     | Snoop connects rendered measurements and style information back to its scanned component/source model, and adds repository-level component and usage views. Browser DevTools remains essential for deep browser debugging.                                   |
| **Snoop**                                                                  | Connecting repository-derived component discovery, rendered UI inspection, style/source understanding and component-related checks in one local workspace.             | It is not a replacement for the tools above; it brings complementary project-aware context into one place.                                                                                                                                                   |

The distinction is not that one tool is universally better. Storybook is strongest
when a team wants authored stories, component documentation and a mature
component-testing workflow. Onlook is focused on visually designing and changing
real React code. React DevTools specializes in React runtime inspection, while
browser DevTools specializes in browser-level debugging. Snoop currently focuses
on repository-derived component discovery, source usages, rendered measurements,
style provenance and diagnostics. These tools can be used together rather than
being treated as mutually exclusive.

---

## Current capabilities and limitations

Snoop is actively evolving. The following describes the current 0.6.5 release and the `next` branch
state, not the long-term product vision.

| Capability                                                    | Current status                                                             |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| React component discovery                                     | Available                                                                  |
| Component tree, search and usage map                          | Available                                                                  |
| JSX usage-site information                                    | Available                                                                  |
| TypeScript/JavaScript path-alias resolution                   | Available for supported tsconfig/jsconfig paths and baseUrl configurations |
| Next.js snoop.config.ts support                               | Available for scan, rules, sweep and editor settings                       |
| Vite live app inspection                                      | Available                                                                  |
| Vite isolated component canvas                                | Available                                                                  |
| Next.js live app inspection                                   | Available                                                                  |
| Next.js isolated component canvas                             | Client components, after `snoop init` adds the dev-only canvas route       |
| Runtime geometry and overlays                                 | Available for rendered, tagged elements                                    |
| Inline, global CSS, CSS Modules and Tailwind v3/v4 provenance | Supported, with documented limitations                                     |
| Cascade, token impact and snapshot diff                       | Available in the workbench                                                 |
| Snoop diagnostics                                             | Available                                                                  |
| Project Vitest/Jest test integration                          | Available where a supported runner is detected                             |
| Source write-back / visual editing                            | Not part of the current 0.6.5 release                                      |
| AI agent                                                      | Not included                                                               |
| Vue, Svelte, Solid or Angular adapters                        | Not currently supported                                                    |
| Electron desktop application                                  | Not included                                                               |

Recent work also improves alias-aware usage/dead-code analysis, Next.js
configuration handling, route-sweep redirect reporting, token usage detection,
accessibility script delivery, and recovery from slow or disconnected dashboard
states.

Snoop is development-only. It should not add its instrumentation or dashboard to
production builds. The current product is local-first and does not require an AI
provider or hosted Snoop service.

---

## How it works

At a high level:

1. The CLI and adapter detect and scan supported project files.
2. The scanner builds a manifest containing component definitions, usages,
   imports, styles and diagnostics.
3. A development-only transform tags supported JSX elements with source
   locations.
4. The runtime agent observes rendered elements in the browser and reports
   geometry and computed styles.
5. The local dashboard connects the repository manifest with runtime
   observations and lets the developer explore the results.

Snoop keeps static facts and runtime observations distinct. A source component
may exist without being rendered on the current route; a rendered element may
have inferred or unavailable source mapping. The UI should communicate these
differences rather than guessing.

---

## Design principles

1. **Accuracy before breadth.** A measured value should agree with the browser;
   an unknown value is better than a fabricated one.
2. **Evidence before conclusions.** Static usage and dead-code results are
   reported with their limits.
3. **Local-first.** Core inspection does not require a hosted service or AI.
4. **Development-only.** Instrumentation is restricted to supported development
   workflows and must not leak into production builds.
5. **One project model.** The CLI, adapters and workspace share versioned
   manifest and diagnostic contracts.
6. **Small, focused integrations.** Prefer established tools over rebuilding
   their core functionality.
7. **Safe changes.** Current inspection is read-only with respect to application
   source. Future editing must preview changes and require explicit approval.

---

## Roadmap

The immediate focus is improving the existing workbench and hardening component
isolation. Future directions include safer visual-to-source editing, broader
testing integrations and additional framework adapters. These are roadmap
items, not claims about the current release.

---

## Development

```bash
pnpm install
pnpm check
```

Individual checks:

```bash
pnpm build
pnpm test
pnpm typecheck
pnpm lint
pnpm docs:links
pnpm pack:smoke
```

Snoop is released under the [MIT License](LICENSE). See
[CONTRIBUTING.md](CONTRIBUTING.md).
