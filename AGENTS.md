# AGENTS.md

Instructions for coding agents working in this repository.

## 1. What this project is

Snoop is a local, no-AI **component workbench** for React apps, served at `/ui`
from a dev plugin. It turns a repository into an inspectable component catalog:

- **Left sidebar:** every exported component found in the repo, with usage and
  dead-code status, searchable and selectable.
- **Center canvas:** the exact selected component rendered in isolation,
  Storybook-style, without hand-written stories. The whole-app iframe inspector
  remains available for in-context debugging and route sweeps.
- **Right sidebar:** all properties of the selected component — declared props,
  runtime values, controls, pseudo-states, and viewport.
- **Edits panel:** live prop overrides and class/style edits in a side panel,
  previewed before they affect anything; source write-back with preview, diff,
  and undo follows once the safety rails are in place.
- **Per-component tests:** both Snoop's own diagnostics for that component and
  the project's component tests (Vitest/Jest, filtered to its file).

Snoop keeps the measured geometry, style provenance (inline, global CSS, CSS
Modules, Tailwind v3/v4), cascade/impact views, deterministic rules, and baseline
from the 0.5.0 read-only inspector as its foundation.

The authoritative product, strategy, and dependency document is `handbook.md`.
Read it before making architectural changes. If this file and `handbook.md`
conflict, stop and raise the conflict instead of silently choosing one.

## 2. Current status

0.5.0 is published on npm (`latest`) with the read-only inspector foundation:
M0 foundations, M1 scanner/CLI/demo fixtures, M2 Vite plugin, `/ui` shell,
manifest API, and WebSocket bridge, M3 tagging, runtime measurement, overlay,
and click-to-source, M4 style resolver and provenance, and M5 rules, diagnostics,
and baseline; 0.3 rules depth, 0.4 usage map, 0.5 states & variants, and 0.6
cascade/impact/diff are implemented.

**Direction change (2026-12-24):** the product is now the component workbench
described in §1. The remaining 0.7/0.8 read-only roadmap and the "v1 write-back"
line are superseded by the workbench milestones below; keep changes minimal and
reviewable, and build on the existing scanner, provenance, and rules rather than
replacing them.

Workbench milestones (in order):

- CW-1: three-pane `/ui` layout — repo component catalog on the left, isolated
  component canvas in the center, properties panel on the right. **Implemented.**
- CW-2: prop overrides and live edits panel — control declared props, override
  classes/styles, preview changes; safe source write-back with diff and undo.
- CW-3: per-component test runner — Snoop diagnostics for the selected
  component plus the project's Vitest/Jest tests filtered to that component.
  **Implemented** as the Tests tab backed by `GET /__snoop/tests`.
- CW-4: isolation hardening — providers, fixtures, responsive and theme controls,
  Next/Vite parity, performance and bundle gates.

`examples/demo-modern` and `examples/demo-legacy` are retained as golden and
Vite 6 / Tailwind 3 compatibility fixtures; `examples/demo-vite` is the
human-facing workbench showcase used by browser parity and the quickstart e2e.

## 3. Non-negotiable principles

1. **Accuracy before breadth.** Measured values must match browser DevTools.
   One wrong number is worse than ten missing features.
2. **Calm by default.** Few, actionable diagnostics with severity and confidence.
   Baseline support must prevent a first scan from becoming noise.
3. **Local-first and no AI.** No telemetry, no analytics, no outbound network
   calls from Snoop at install time or runtime. AI is not part of core, v1, or
   the MVP.
4. **Dev-only.** The Vite plugin uses `apply: 'serve'`. No Snoop code, source
   tags, or middleware may appear in a production build.
5. **One schema everywhere.** The dashboard, CLI, CI, and future tools read the
   same manifest and diagnostic formats.
6. **Small, boring dependencies.** Prefer widely used, maintained, permissively
   licensed packages. Do not add a dependency without a reason and a size check.
7. **Safe writes.** Snoop only writes under `.snoop/` by default. `snoop init`
   may create `snoop.config.ts` only when it does not already exist, and in a Next.js
   App Router project may add one dev-only agent `<script>` tag to the root layout
   (idempotent, skipped when the layout cannot be parsed safely). Workbench edits
   are opt-in and user-triggered: prop overrides and style edits are previews
   first; source write-back must show a diff, be undoable byte-for-byte, refuse
   stale files, warn on a dirty git tree, and never run in a production build.

## 4. MVP scope

### In scope (component workbench)

- One `snoop-ui` npm wrapper package, Vite first, React 18/19, dev-only
- Component discovery, props, usage graph, content-hash cache
- Three-pane `/ui`: repo component catalog, isolated component canvas, properties
  panel, plus the whole-app iframe inspector mode and `/ui/usage`
- Tagging transform, runtime measurement, click-to-source, route sweep
- Style provenance for inline styles, global CSS, CSS Modules, Tailwind v3/v4
- Cascade, impact ("affects N places"), token dependency graph, snapshot diff
- All 17 deterministic rules, severity, confidence, baseline
- Edits panel: live prop overrides and class/style edits; safe source write-back
  with preview, diff, and undo
- Per-component test runner: Snoop diagnostics for the selected component and
  the project's own Vitest/Jest tests filtered to that component
- Isolation config: providers, fixtures, responsive and theme controls
- `snoop init` and `snoop scan`, manifest and diagnostic JSON schemas, Markdown docs
- Safety, performance, bundle, and packaging gates

### Out of scope

- CSS-in-JS source provenance (CSSOM values may still be shown; provenance is labelled unknown)
- Shadow DOM
- AI, Figma, telemetry, cloud features
- A full documentation site or hosted static component site
- Playwright `--measure` in core

## 5. Locked decisions

- **Measurement model:** two modes share one protocol. The **app inspector**
  embeds the running app in a same-origin iframe; the runtime agent runs inside
  the app and the overlay is rendered inside the app document. The same protocol
  supports a pop-out tab if framing fails. Only rendered elements are measured;
  unrendered components show an explicit "not rendered" state. A user-triggered
  route sweep may navigate that iframe through a route list (config plus
  same-origin link discovery) and still only measures what renders. The
  **workbench canvas** mounts the selected component in isolation and measures
  that canvas with the same agent; component providers and fixtures come from
  config, never from guessing React internals.
- **Workbench isolation and edits:** the canvas renders a component from its
  manifest source location plus user-configured providers/fixtures; no Storybook
  packages are required. The properties panel edits prop overrides and
  class/style previews first. Any source write-back is a separate, explicitly
  user-triggered path with preview diff, byte-for-byte undo, stale-file refusal,
  and a dirty-git warning. Do not guess dynamic class names or string-replace
  source.
- **Source mapping:** the tagging transform adds `data-snoop-src="file:line:col"`
  to intrinsic JSX elements. The scanner builds a containment index from source
  locations to components. Do not depend on React fiber internals or
  `_debugSource`; React 19 removed it.
- **Style resolution:** browser CSSOM is the source of truth for the winning
  declaration and resolved value. PostCSS parsing supplies file/line provenance
  and the token table. Tailwind v3 theme values come from Tailwind's
  `resolveConfig`; Tailwind v4 values come from CSS `@theme` variables and the
  generated stylesheet. Do not reimplement the Tailwind engine. Dynamic class
  names are read-only and labelled.
- **Dashboard stack:** Preact plus plain CSS. No UI kit.
- **Manifest location:** `.snoop/manifest.json` by default. Do not write a root
  `components.json`; it collides with shadcn/ui projects. `scan --out` can
  override.
- **Docs:** Markdown in `docs/` for the MVP. Keep it site-agnostic so VitePress
  or Starlight can consume it later. Relative-link checking is active from M0.
  The quickstart e2e test goes live as soon as `/ui` exists in M2.
- **Static viewer:** a single-file `snoop scan --report` is an M6 stretch goal,
  capped at 2–3 days and cut first if M6 is tight. A full static viewer is
  post-0.1.
- **Measurement in CI:** snapshot export from the open app is the first
  post-0.1 follow-up. Playwright is only a separate optional package if demand
  appears. Do not add Playwright to the core install.
- **Publishing:** public under the MIT license. Users install the unscoped
  `snoop-ui` wrapper (published from the maintainer's personal npm account, rubyaj24); the
  `@snoopui/*` packages live in the `snoopui` npm org. `@snoopui/adapter-next`
  is public but internal (a dependency of `snoop-ui`, exposed as `snoop-ui/next`).
  The Remix and TanStack adapters are stubs and stay `"private": true`.

## 6. Stack and version policy

- Package manager: pnpm 11.
- Node: `>=22.18.0`. This is the highest real floor of the toolchain: Vite 8
  requires `>=22.12.0`, and tsup 9 requires `^22.18.0 || ^24.11.0 || >=26.0.0`.
- Runtime shape: ESM only, `"type": "module"`.
- Build: tsup for Node entries, Vite for the browser client and runtime.
- Tests: Vitest.
- Contracts: zod 4.6.x, including `z.toJSONSchema()` for committed JSON Schemas.
- Dashboard: Preact 11 plus plain CSS.
- Peer ranges:
  - `react`: `^18.3.0 || ^19.0.0`
  - `react-dom`: `^18.3.0 || ^19.0.0`
  - `vite`: `^6.3.1 || ^7.0.0 || ^8.0.0` (optional peer)
  - `tailwindcss`: `^3.4.0 || ^4.0.0` (optional peer)

### CI matrix

Test the endpoints, not the cross-product.

| Axis             | Primary | Compatibility                       | Nightly |
| ---------------- | ------- | ----------------------------------- | ------- |
| Node             | 24      | 22                                  | 26      |
| React            | 19.3.x  | 18.3.1                              | latest  |
| Vite             | 8.3.x   | 6.3.1                               | latest  |
| Tailwind         | 4.3.x   | 3.4.x                               | latest  |
| TypeScript build | 6.0.x   | declarations checked on 5.9/6.0/7.0 | next    |

The build/lint TypeScript version is pinned to 6.0.x because typescript-eslint
8.72 declares `typescript >=4.8.4 <6.1.0`. Declaration consumers are still
checked against the newer compiler in the compatibility job.

Fixtures:

- `examples/demo-vite`: React 19 + Vite 8 + Tailwind 4, with CSS `@theme`; the
  human-facing showcase for the workbench.
- `examples/demo-next`: Next.js App Router demo for `snoop-ui/next`.
- Compatibility fixtures for Vite 6.3.1 / Tailwind 3 must be restored (or the
  golden, Tailwind v3, browser parity, and quickstart tests migrated) before
  `pnpm check` is green. Do not add a full matrix of cross-combinations without a
  reported bug.

Pin exact runtime dependency versions in the lockfile. Keep peer ranges as ranges.

## 7. Repository layout

The repository is a pnpm workspace (`packages/*`, `examples/*`). Published and
internal packages live under `packages/`: `core`, `cli`, `runtime`,
`adapter-vite`, `adapter-next`, `adapter-remix` (stub), `adapter-tanstack`
(stub), `unplugin`, and the `snoop-ui` wrapper. Cascade, impact, and snapshot
diff code lives in `packages/core/src/rules/{cascade,impact}.ts` and
`packages/core/src/scan/diff.ts`. The root `src/` tree below is an older
single-package layout that is still tracked and still holds the dashboard
client (`src/client`), the plugin, and the CLI entry; `packages/core/src` has
since diverged from it (for example it adds the cascade/impact rules and
`scan/diff.ts`). Which of the two trees is the source of truth for each module
has not been reconciled in this file; check the build config before editing a
module that exists in both.

Root layout (legacy single-package view):

```
snoop-ui/
├─ AGENTS.md
├─ handbook.md
├─ package.json
├─ tsconfig.json
├─ tsup.config.ts
├─ vite.client.config.ts
├─ vitest.config.ts
├─ pnpm-workspace.yaml
├─ docs/
├─ examples/
│  ├─ demo-vite/
│  └─ demo-next/
├─ scripts/
├─ src/
│  ├─ index.ts
│  ├─ config.ts
│  ├─ schema/{common,manifest,diagnostics,config}.ts
│  ├─ scanner/
│  ├─ styles/
│  ├─ rules/
│  ├─ runtime/
│  ├─ server/
│  ├─ plugin/
│  ├─ client/
│  ├─ cli/
│  └─ utils/
└─ tests/
   ├─ unit/
   ├─ browser/
   ├─ golden/
   ├─ fixtures/
   ├─ parity/
   └─ safety/
```

The root `src/` folders map to the `packages/*` boundaries above.

## 8. Commands

Target commands, wired as M0 lands:

```bash
pnpm install
pnpm dev
pnpm build
pnpm test
pnpm test:watch
pnpm test:browser   # runtime parity against a real Chrome; skips without one
pnpm typecheck
pnpm lint
pnpm format
pnpm check          # the single local gate; must match CI
pnpm bundle:size
pnpm docs:links
pnpm pack:smoke
pnpm licenses:check
```

Do not add a script without wiring it into `pnpm check` or CI. Do not weaken a
gate to make CI pass; fix the cause or raise the issue.

## 9. Architecture rules

- Server code must never import browser-only modules. The runtime agent must
  never import Node built-ins.
- The plugin is Vite-first. Keep the server core bundler-agnostic so `unplugin`
  can be added in v1 without a rewrite.
- The client is isolated from the host app's React. Do not import the app's
  React or UI kit into the dashboard.
- Every scan failure is per-file: one unparsable file becomes a warning, never a
  crashed scan.
- Manifest output is deterministic: sorted arrays, POSIX-relative paths, stable
  IDs, no timestamps in the artifact.
- Diagnostic fingerprints must survive ordinary line shifts; do not fingerprint
  on line numbers alone.
- Measurements are a separate payload/artifact, not merged into the manifest by
  default.
- Style provenance must distinguish `EXTRACTED` from `INFERRED`. When a source
  line is ambiguous, say so.
- Rules are independent functions over the manifest and style data. No rule may
  depend on another rule's output.
- The browser agent must be cheap: measure visible elements by default, and send
  full style detail only for the selected element.

## 10. Coding conventions

- TypeScript strict. Avoid `any`; if it is unavoidable, isolate it and explain.
- Prefer small pure functions and explicit types at module boundaries.
- Validate external input with zod. Do not hand-roll schema checks.
- User-facing errors should be plain language and link to a troubleshooting
  entry when one exists.
- Prefer plain CSS for the dashboard. Do not add a component library.
- Keep the runtime agent and client bundles small; check the budgets before
  adding a dependency.
- No console noise in production paths. Dev-only logs are fine behind a flag.
- Tests live next to the behavior they cover; fixtures live under `tests/`.
- Update the relevant docs in the same PR as a behavior change.
- Add a changeset for user-facing changes once the package is publishable.

## 11. Testing and CI gates

Every release must keep these green:

- Scanner golden tests: fixture projects in, expected manifests out.
- Resolver fixtures: inline, global CSS, CSS Modules, Tailwind v3, Tailwind v4.
- Measurement parity: a headless Chrome check compares Snoop values with the
  browser's own `getBoundingClientRect()` and `getComputedStyle()` within 1px.
  It uses raw CDP over the existing `ws` dependency, skips locally when no
  browser is found, and fails in CI when the browser is missing.
- Bundle budgets: `pnpm bundle:size` fails when the runtime agent or the
  dashboard grows past its budget.
- Rules: positive and negative fixture per rule.
- Baseline: known issues hidden, new issues visible, fingerprints stable.
- Safety: production build contains no Snoop code or source tags.
- Privacy: no outbound network requests from Snoop at runtime.
- Packaging: `npm pack` installs into a fresh fixture and opens `/ui`.
- Docs: relative links pass; quickstart commands are exercised in e2e.
- Performance: 500-component synthetic project; first scan and incremental scan
  budgets recorded.
- Bundle budgets: runtime agent and client sizes enforced.
- Supply chain: lockfile, license check, advisory check.

## 12. Things not to do

- Do not add AI, analytics, crash reporting, or telemetry.
- Do not add outbound network calls to the package.
- Do not write source without a preview diff, undo, stale-file check, and explicit user action.
- Do not add webpack, Rspack, or esbuild support before the workbench is stable. Next.js ships only as the `snoop-ui/next` adapter.
- Do not add Playwright to the core install.
- Do not write a root `components.json`.
- Do not rely on React fiber internals or `_debugSource`.
- Do not reimplement Tailwind resolution; use Tailwind's APIs and generated CSS.
- Do not edit dynamic class names or string-replace source.
- Do not publish the stub adapters (`adapter-remix`, `adapter-tanstack`). `adapter-next` is public as an internal dependency target of `snoop-ui`.
- Do not create new packages beyond the existing `packages/*` set without a boundary that hurts. (The repo is already a pnpm workspace.)
- Do not add a dependency that conflicts with the license policy or bundle
  budgets.

## 13. PR and commit conventions

- One milestone slice per PR; keep changes reviewable.
- Commit messages: `feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`.
- Include the reason for a new dependency in the PR description and update the
  dependency notes in `docs/` if user-facing.
- Never commit `dist/`, `.snoop/`, coverage output, Playwright artifacts, or
  local config.
- If a decision in this file changes, update this file and the relevant docs in
  the same PR.

## 14. Decision log

| Date       | Decision                                                                                                                                                                                                                       | Rationale                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-11 | Vite-first, single package                                                                                                                                                                                                     | Fastest path to a usable MVP; split later only when needed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-11 | Iframe + in-app overlay, pop-out fallback                                                                                                                                                                                      | Zero-config measurement of the running app without a providers registry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-11 | Tags plus containment index for source mapping                                                                                                                                                                                 | React 18/19 safe; no dependency on fiber internals                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-11 | CSSOM truth, PostCSS provenance                                                                                                                                                                                                | Accurate values for any CSS source; static labels for editing later                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-11 | Tailwind v3 `resolveConfig`, v4 `@theme`                                                                                                                                                                                       | Use Tailwind's own semantics instead of a fragile parser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-11 | Markdown docs in MVP                                                                                                                                                                                                           | Content first; site after beta feedback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-11 | Single-file report as M6 stretch                                                                                                                                                                                               | Cheap static artifact without committing to a full viewer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-11 | Snapshot export after 0.1; Playwright separate                                                                                                                                                                                 | Keeps the default install small and local-first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-11 | Publishing name and license deferred                                                                                                                                                                                           | Avoid blocking engineering on an unresolved brand/license decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-11 | Node floor `>=22.18.0`                                                                                                                                                                                                         | Highest real toolchain floor: Vite 8 needs 22.12, tsup 9 needs 22.18                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-11-11 | Build/lint TypeScript 6.0.x                                                                                                                                                                                                    | typescript-eslint 8.72 does not accept TypeScript 7 yet; consumers are still checked against 7.0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-11 | `attw --profile esm-only`, `licenses:check` script                                                                                                                                                                             | The package is ESM-only; `pnpm licenses` is a pnpm builtin and cannot be a script name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-11-11 | react-docgen v8 primary; Babel for ranges/imports/JSX                                                                                                                                                                          | Handles multiple exports, TS props/defaults, `memo`, and `forwardRef` without a hand-rolled type parser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-11 | Scanner includes only exported components                                                                                                                                                                                      | Matches the product promise and avoids listing private helpers as inspectable components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-11 | Import edges only for single-component modules                                                                                                                                                                                 | Multi-component modules rely on `renders` edges instead of guessing which sibling owns an import                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-11 | Scanner cache at `.snoop/cache/scanner.v1.json`                                                                                                                                                                                | SHA-256 content hash per file; cache failures are ignored and never fail a scan                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-11 | Dev server core is Connect middleware plus `ws`, API under `/__snoop`                                                                                                                                                          | Keeps the core bundler-agnostic for a later `unplugin`; the dashboard base path stays configurable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-11 | Plugin uses Vite's watcher, not a second `chokidar` instance                                                                                                                                                                   | One file watcher avoids duplicate events; `chokidar` was dropped as a direct dependency                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-11 | Dashboard fetches session/status/manifest and subscribes to snapshots                                                                                                                                                          | Works even when the WebSocket bridge is blocked; HTTP snapshot is the fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-11 | Quickstart e2e is a Vite dev-server script, not Playwright                                                                                                                                                                     | Exercises `/ui`, the manifest API, and the bridge without adding Playwright to the core install                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-12 | Tagging edits source text after the tag name; Babel parser only                                                                                                                                                                | Keeps formatting and comments, avoids codegen churn, and tags exactly the intrinsic elements the DOM can show                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-11-12 | The agent is injected as an inline module with `transformIndexHtml` order `pre`                                                                                                                                                | Vite rewrites the inline module into an html-proxy request before its own dev HTML hook; injecting later leaves an unprocessed `virtual:` import                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-12 | Bridge is a role-based relay; the server never reads payloads                                                                                                                                                                  | Keeps measurement protocol on the client side and the server bundler-agnostic, with `refresh` still dashboard-only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-12 | Browser parity uses raw CDP over the existing `ws` dependency                                                                                                                                                                  | Proves geometry and computed style without adding Playwright to the core install; skips locally when no Chrome exists, fails in CI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-12 | Bundle budgets in `scripts/check-bundle-size.mjs`                                                                                                                                                                              | Enforces the handbook budget for the agent and dashboard on every `pnpm check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-13 | CSSOM supplies winning declarations; static index supplies provenance                                                                                                                                                          | Keeps measured values accurate for any CSS source while file/line labels stay static and cheap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-13 | Style index served at `/__snoop/styles`, not merged into the manifest                                                                                                                                                          | Keeps measurement and provenance separate and lets the dashboard retry the index without rescanning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-13 | Tailwind v3 tokens from `resolveConfig`, diffed against the default theme; v4 from `@theme`                                                                                                                                    | Reuses Tailwind's own semantics without dumping the whole default palette into the token table                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-13 | CSS Modules class maps come from Vite `transformRequest`                                                                                                                                                                       | Uses the exact transform the app runs instead of reimplementing Vite's class naming                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-13 | Scanner cache bumped to `.snoop/cache/scanner.v2.json`                                                                                                                                                                         | File analysis now records inline `style` prop ranges; v1 entries lack them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-13 | Initial style scan deferred until the Vite `listening` event                                                                                                                                                                   | CSS Module `transformRequest` needs a listening dev server; avoids racing plugin setup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-11-14 | Three MVP rules: hardcoded match, near match (lengths), undefined var                                                                                                                                                          | Small, deterministic rule set with severity, confidence, and optional fixes; no rule depends on another                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-14 | Diagnostics schema with severity, confidence, fingerprint                                                                                                                                                                      | Mirrors LSP diagnostics; baseline excludes line numbers for stability                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-11-14 | Issues panel in dashboard with severity badges and fix preview                                                                                                                                                                 | Read-only MVP; write-back is v1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-14 | Rules configurable in `snoop.config.ts` with `off`/`info`/`warning`/`error`                                                                                                                                                    | Per-rule severity control without a full rule API                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-15 | Vite peer range widened to `^6.3.1 \|\| ^7.0.0 \|\| ^8.0.0`; 6.3.1 is the compatibility endpoint                                                                                                                               | Vite 6 is about 14% of weekly Vite downloads and the plugin's hooks all exist in 6.3; `demo-legacy` and a pack-smoke CI run pin 6.3.1, with `@vitejs/plugin-react` 5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-11-15 | `snoop-ui` is a thin wrapper in `packages/snoop-ui`; the workspace root is private `snoop-ui-workspace`                                                                                                                        | One short install name for users; it re-exports `@snoopui/core`, exposes `snoop-ui/vite`, and provides the `snoop` bin, so the `snoop init` config import resolves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-15 | Public MIT release; `snoop-ui` unscoped wrapper plus `@snoopui/*` org packages                                                                                                                                                 | Short install name owned by the maintainer account, scoped packages in the org; stub adapters stay private. Supersedes the deferred publishing decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-11-15 | Wrapper stays `snoop-ui` (rubyaj24 account); scoped packages stay `@snoopui/*` in the `snoopui` org                                                                                                                            | npm rejected publishing `snoopui` with 403 because the name is too similar to `snoop-ui`; the GitHub repo name and the internal Vite plugin name are unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-16 | Next adapter uses fixed port 4123 on 127.0.0.1, absolute agent URL, exact-origin allow-list                                                                                                                                    | A random port could not be known to the agent tag; the app origin differs from the Snoop server origin, so the WS and `/__snoop/session` allow listed app origins only, keep the session token, and a taken port is a loud error with no fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-17 | `@snoopui/adapter-next` stays public and internal; exposed as `snoop-ui/next`; peer `next` is `^15.0.0 \|\| ^16.0.0`; all packages 0.1.1                                                                                       | The wrapper depends on it, so it must be installable; Next 14 dropped; the maintainer explicitly directed Next support, which overrides the earlier "Next.js out of MVP" line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-11-24 | `layout/proximity` and `style/redundant-rules` ship in 0.2 as read-only rules; coverage reports are generated per package and wired into `pnpm check`                                                                          | The 0.2 stabilization work pulls the two planned v1 diagnostics forward without adding write-back; full-repo coverage cannot resolve all workspace-only dependencies, so the core and Next adapter are measured where their tests run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-11-25 | `component/extract-candidate` is a read-only 0.x rule fed by scanner `jsxBlocks` in the manifest; scanner cache bumped to v4 (`.snoop/cache/scanner.v4.json`); manifest keeps only blocks that meet a rule threshold           | Rules only see the manifest, so the scanner records JSX structure (node count, depth, structural hash, hardcoded text); suggests extraction only, no write-back, fingerprints use the hash and never line numbers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-30 | Route sweep: the dashboard may navigate the same-origin preview iframe through a route list; measured rules run server-side through one compute-only `POST /__snoop/measured`; results kept per route in the dashboard session | The user approved extending "only rendered elements are measured": the sweep still measures only what renders. Routes come from `sweep.routes` plus DOM link discovery, never router parsing. Read-only: the endpoint needs the session token and same origin, writes nothing, and results never enter the manifest or baseline; the dashboard does not bundle the rule engine. Measured-rule fingerprints are `file:Component:tag@dLine:col` (line offset inside the enclosing manifest component, not a rank within the measured set) so they match across routes, scroll positions and sibling sets; older baseline entries for those rules no longer match. `scanProject` also takes `rules` from config, so CLI scans honour severities and `off`; passive recording drops elements when the iframe navigated before they settled |
| 2026-12-01 | Entry points for dead-component detection: `App`, `main.*`, page globs, module-level JSX, `import()`, value references                                                                                                         | A component rendered only by routing, bootstrap code, or passed as a value is in use; self renders do not count                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-12-01 | `/ui/usage` is a client-side view over `usageMap`, `deadComponents`, `unusedExports`, and edges; clusters are derived in the browser; the server serves the dashboard shell at `<basePath>/usage`                              | No manifest change needed; read-only; the inspector stays mounted so preview state survives                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-12-24 | Pivot to component workbench: repo catalog (left), isolated canvas (center), properties + edits panel (right), per-component tests (Snoop diagnostics + project's Vitest/Jest tests)                                           | The maintainer's stated product vision; the read-only inspector shipped as 0.5.0 did not match it and explained the sense of not reaching a public release. Supersedes the remaining 0.7/0.8 read-only roadmap and the "write-back is v1" gate; the existing scanner, CSSOM/PostCSS provenance, rules, usage map, and cascade engine become the workbench foundation. Isolation uses manifest source locations plus config providers/fixtures, no Storybook runtime; edits start as previews and source write-back keeps preview diff, byte-for-byte undo, stale-file refusal, and a dirty-git warning                                                                                                                                                                                                                                 |
| 2026-12-26 | Adopt `docs/PRODUCT-ROADMAP.md` as the product sequencing document. Mapping: CW-1 and CW-3 are done and correspond to roadmap 0.6 Workspace Foundation and part of 0.7 Component Laboratory; CW-2 folds into roadmap 0.7; CW-4 folds into 0.7/0.8. Roadmap 0.10 (Git workflows incl. fetch/pull/push) and 0.11 (contextual agent/AI) are **deferred and not authorized**: principle 3 (no AI, no outbound network calls) and section 12 stay in force until an explicit later decision amends them. Playwright and Storybook integrations must be optional separate packages, never alter Storybook config, and never write outside allowed paths without the safe-write rules. Preact 11 plus plain CSS stays the dashboard stack and the Connect + `ws` server stays; the roadmap's React/Tailwind/Fastify/SQLite/Electron rows are not adopted. Naming: the old "0.6" (cascade/impact/diff) is already implemented and shipped in 0.5.0; roadmap "0.6.0" means Workspace Foundation. | Removes contradictions between the roadmap, AGENTS.md, and the cascade plan without changing locked decisions |
| 2026-12-26 | 0.6.0 workspace redesign of the `/ui` dashboard (CW-1 layout update): global header, Explorer (Application/Components modes, status filters), Workspace (preview only), Inspector sections Properties/Appearance/Code/Quality, bottom drawer (Diagnostics, Test results); footer status bar removed. Cut: project switcher, Settings, Console tab, zoom control | Simplifies the three-pane UI without removing working behavior; cut items would be new features. Client-only change, see `docs/0.6-workspace-redesign-plan.md` |

## 15. How to use this file

At the start of a task:

1. Read `handbook.md` and this file.
2. Check the current milestone and stay inside it.
3. Inspect the existing code and tests before proposing changes.
4. Make the smallest change that satisfies the milestone gate.
5. Run `pnpm check` and the relevant CI gates.
6. Update docs and this decision log when a decision changes.

If a request conflicts with this file, surface the conflict before coding.
