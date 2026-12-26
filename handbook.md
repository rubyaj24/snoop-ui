# Snoop: Docs, Strategy and Dependencies Handbook

The working reference for building Snoop, a local-first component workbench for React. It turns a repository into a component catalog on the left, renders the selected component in isolation in the center, shows its properties and style sources on the right, supports live edits and prop overrides, and runs both Snoop diagnostics and the project's component tests. Research notes reflect what was found in November 2026; verify anything marked as unconfirmed before relying on it.

## 1. Positioning

**One line:** A Storybook that reads your repo directly — every component in a live canvas, with real props, real style sources, and its tests.

**Explainer:** Install `snoop-ui`, open `/ui`, pick any exported component from the left sidebar, and inspect or override it in the center canvas while the right sidebar shows its props, measured geometry, winning CSS rules with file and line, deterministic diagnostics, and per-component test results. No hand-written stories, no AI, no telemetry, dev only.

**Audience:** React developers maintaining an existing app with Tailwind, CSS Modules, or design tokens — debugging "why is this 13px and where do I change it?", previewing prop/styling overrides, and cleaning up drift and dead code. Secondary: tech leads and reviewers who want baseline-gated diagnostics and per-component test results.

### Competitive landscape

| Tool              | What it is                                                                                 | Overlap                              | Snoop's angle                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Onlook            | Open-source visual editor for React that writes changes back to code; AI features included | Write-back, Tailwind and CSS Modules | Separate app vs. an npm package inside the project; no diagnosis layer                                                                                       |
| react-rewrite     | Overlay editor via local proxy; no AI; writes to source                                    | Write-back, no-AI claim              | Tailwind-centred, one page at a time, no component tree or issues engine                                                                                     |
| Visualize Library | Zero-config component explorer with docgen props                                           | Catalog, props                       | Read-only; no geometry, cascade or write-back                                                                                                                |
| AnyComp           | Auto-registers components, Storybook-style browser                                         | Catalog                              | No geometry or style analysis                                                                                                                                |
| PropCreep Insight | Component tree and `components.json` with a static viewer                                  | Manifest and viewer idea             | Optional AI keys; read-only; low reach                                                                                                                       |
| Storybook / Ladle | Component explorers driven by hand-written stories                                         | Catalog, controls, component tests   | No stories to write: Snoop reads the repo directly, adds DevTools-accurate geometry, style provenance and diagnostics, and lives inside the app's dev server |

**What nobody combined (as far as the research found):** a `/ui` route from an npm install that derives a component workbench from the repo itself — labelled geometry skeletons, one resolver across inline, Tailwind, global CSS and CSS modules, a rule-based issues engine, live prop/style overrides, per-component tests, a static JSON manifest, and no required AI. The search was limited, so keep watching this space.

**Unconfirmed:** whether Onlook's current release is Mac-only. Older releases had a Windows build. Do not base strategy on a platform gap; the lasting advantage is that Snoop lives inside the project and works on any OS, editor and CI.

### Who uses it

| Who                           | Situation                                           | What Snoop does                                                       |
| ----------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| Developer joining a project   | "What components exist here?"                       | Repo catalog of every component, props, and where each is used        |
| Developer fixing a layout bug | "Why is this 13px and not 12px?"                    | Winning CSS rule, its file and line, cascade, and measured geometry   |
| Developer prototyping a state | "How does this card look with `variant='compact'`?" | Isolated canvas with prop controls and live class/style overrides     |
| Developer verifying a change  | "Did I break this component?"                       | Snoop diagnostics plus the project's tests filtered to that component |
| Tech lead on a growing app    | "Our styles are getting messy."                     | Repeated hardcoded values, duplicate tokens, and dead-component map   |
| Legacy app cleanup            | "Nobody knows what's dead."                         | Components never rendered or never imported                           |

### Scope by release

**Current direction (2026-12-24): component workbench.** The 0.5.0 read-only
inspector is the shipped foundation; the product is now the workbench in §1.
Work proceeds in these slices:

1. **CW-1 — Three-pane `/ui` (implemented):** repo-derived component catalog on
   the left, isolated component canvas in the center (no hand-written stories),
   properties panel on the right. Keep the whole-app iframe inspector mode
   alongside it.
2. **CW-2 — Edits & prop overrides:** declared-prop controls, class/style
   overrides previewed live, then opt-in source write-back with preview diff,
   byte-for-byte undo, stale-file refusal, and a dirty-git warning.
3. **CW-3 — Per-component tests (implemented):** run Snoop diagnostics for the
   selected component and the project's Vitest/Jest tests filtered to its file,
   in one results panel via the same-origin `/__snoop/tests` endpoint.
4. **CW-4 — Isolation & release hardening:** providers, fixtures, responsive and
   theme controls, Vite/Next parity, performance and bundle gates.

The plan below through 0.4 records what shipped as 0.5.0. **0.5–0.8 and "v1
(write-back)" are historical and superseded** by CW-1–CW-4; their useful ideas
(providers, snapshot export, `snoop check`, health checks, story reader) are
folded into the workbench slices as needed rather than shipped as separate 0.x
releases.

**Roadmap relationship (2026-12-26, see the AGENTS.md decision log).**
`docs/PRODUCT-ROADMAP.md` is the product sequencing document; this handbook
stays the strategy and dependency reference, and `AGENTS.md` wins on safety and
scope. Mapping: CW-1 and CW-3 are done and correspond to roadmap 0.6 Workspace
Foundation and part of 0.7 Component Laboratory; CW-2 folds into 0.7; CW-4 folds
into 0.7/0.8. Roadmap 0.10 (Git workflows including fetch/pull/push) and 0.11
(contextual agent/AI) are **deferred and not authorized**: no AI and no outbound
network calls (section 2 and 5.10) stay in force until an explicit later
decision amends them. Playwright and Storybook integrations must be optional
separate packages. The stack is unchanged: Preact 11 plus plain CSS, and the
Connect middleware plus `ws` server; the roadmap's React/Tailwind/Fastify/
SQLite/Electron rows are proposals, not adopted. Naming: the old "0.6"
(cascade/impact/diff) shipped in 0.5.0, while roadmap "0.6.0" means Workspace
Foundation.

**0.6.0 workspace release (2026-12-26).** The redesigned `/ui` is complete:
Explorer, Workspace, Inspector, and Drawer with collapsible panels (state saved
under `snoop.panels.v1`). The manifest gains `usageSites` (JSX call sites), the
session gains an optional `capabilities` report (framework, React, Tailwind,
test runner) shown in a header popover, the Usages tab steps through rendered
instances using the optional `nth` field of the `select` message, and the
quickstart and Next e2e scripts exercise session, manifest, diagnostics, tests,
and capabilities. All additions are backward compatible. The release is ready to
publish; publishing remains a separate explicit step. CW-2 and CW-4 are still
open and unchanged.

---

Summarised from the Use Cases and Features doc (historical roadmap).

**MVP (0.1)**

- Auto-scan with no setup; component tree with search; props table.
- Skeleton and box-model geometry, with measured sizes that match browser DevTools.
- One style view across inline, Tailwind, global CSS and CSS Modules, with source file and line on every value.
- First three token rules (match, near-match, undefined variable) with severity, confidence, and mute or baseline.
- Static `components.json` manifest. Plus a read-only static viewer: the same client in read-only mode, with no live measurement or editing.
- Dev-only, localhost-only, no AI in the core install, plain-language errors.

**0.2 stabilization**

- Complete docs, coverage reports, and hardening for the shipped scanner, rules, protocol, Tailwind resolver, inspector, and Next adapter.
- Two read-only rules pulled forward from v1: `layout/proximity` (measured element proximity) and `style/redundant-rules` (duplicate CSS declarations). Neither adds write-back.

**0.3 rules depth**

- All remaining read-only rules pulled from v1:
  - `token/duplicate` — same token defined twice
  - `token/overridden` — local value shadows token
  - `selector/leak` — global selector bleeds into component
  - `prop/missing-required` — component rendered without required prop
  - `render/error` — error boundary caught
  - `console/error` — `console.error` in component subtree
  - `image/failed` — `<img>` failed to load
  - `layout/zero-size` — rendered element has 0×0 rect
  - `layout/overflow` — scrollable overflow not intended
  - `a11y/contrast` — text contrast below threshold (lazy `axe-core`)
  - `a11y/axe` — any `axe-core` violation (lazy `axe-core`)
- All read-only: severity, confidence, baseline, fix preview.

**0.4 usage map & dead code**

- Renders graph (who renders what) from existing `renders` edges
- Imports graph (cross-module) from existing `imports` edges
- Dead components: exported, never reached from entry points
- Unused exports: barrel files, dead re-exports
- Cluster view: components grouped by usage frequency
- New `/ui/usage` panel + manifest fields `usageMap`, `deadComponents`.

**0.5 states & variants panel**

- Declared props table from `react-docgen` (already scanned)
- Runtime prop values: actual props seen during session
- Variants: group by prop combinations that produce different class/style output
- Pseudo-state toggle: `:hover`, `:focus`, `:disabled`, `:active` — re-measure on demand
- Media-query slider: test `@media` breakpoints in the iframe.

**0.6 cascade & impact**

- Cascade view: for a selected element, every matching rule in specificity order with source links
- “Affects N places”: for a token/rule, count downstream elements that inherit it
- Token dependency graph: which components use which tokens
- Diff view: compare two snapshots (local vs CI baseline).

**0.7 providers & preview polish**

- Providers option in config: wrap iframe in `<ThemeProvider>`, `<Router>`, etc.
- Responsive width slider: CSS `width` on iframe, instant re-measure
- Light/dark toggle: inject `prefers-color-scheme` or data attr
- Snapshot export: one JSON with all measurements, provenance, diagnostics
- Static viewer (single HTML): `snoop report` opens export without dev server.

**0.8 integrations & CI**

- `snoop check` CLI: runs rules against manifest, exits non-zero
- Baseline in CI: compare diagnostics to committed baseline, fail on new
- Geometry/style baselines: store measured sizes/tokens; fail CI on drift > tolerance
- `unplugin` package: Vite, webpack, Rspack, esbuild from one codebase
- Next.js via `unplugin`: replaces `snoop-ui/next`, works in App + Pages Router
- Storybook reader: parse CSF files as data, show in component tree — never execute stories
- MCP server (opt-in): expose manifest + diagnostics to local assistant; no AI in core
- Exportable HTML report: `snoop scan --report` → single file for tickets/design review.

**v1 (write-back)**

- Edit inline, global CSS, CSS Modules, Tailwind with AST edits, diff, undo stack
- Snap-to-token on edit, extract-to-class, auto-fix on `snoop check --fix`
- Interactive token rename across files

**Later**

- Figma comparison and token sync (separate opt-in package), CSS-in-JS provenance
- Annotated screenshots and comments, new-component builder
- Storybook-style features: controls panel, actions log, generated docs, interaction tests, local visual snapshots, module/API mocking, add-on API, hosted static component site

## 2. Product principles

1. **Accuracy before breadth.** Measured numbers must match browser DevTools. One wrong number costs more trust than ten missing features earn.
2. **Calm by default.** Few alerts, each actionable, each labelled with confidence. A baseline feature hides existing issues so the first scan is not 800 warnings.
3. **Safe edits.** Edits are user-triggered and previewed first: prop and style
   overrides in the canvas, then AST source writes with diff, byte-for-byte
   undo, stale-file check, git-dirty warning, and project-folder writes only.
4. **Local-first by default.** The core makes no network calls, sends no telemetry and needs no keys. AI, if added, is a separate opt-in package.
5. **Zero-config, with escape hatches.** It works on an existing repo with one install; config exists for providers, tokens and ignores.
6. **One schema everywhere.** The UI, CLI, CI and any future editor extension read the same manifest and diagnostic formats.

## 3. Architecture

### Packages

| Package                                       | Responsibility                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------- |
| `@snoop-ui/core`                              | Config, shared types, schema validation, event bus                                     |
| `@snoop-ui/scanner`                           | Component discovery, props, usage graph, content-hash cache                            |
| `@snoop-ui/styles`                            | Style resolver for inline, Tailwind, global CSS and CSS modules; token table           |
| `@snoop-ui/rules`                             | Issues engine: rules that read the manifest and style data and emit diagnostics        |
| `@snoop-ui/runtime`                           | Small browser agent: measures rendered boxes, reads the cascade, catches render errors |
| `@snoop-ui/writer`                            | Write-back: AST edits, diff, undo stack (v1)                                           |
| `@snoop-ui/vite-plugin`, `@snoop-ui/unplugin` | Serve `/ui`, inject the tagging transform, bridge browser and server                   |
| `@snoop-ui/client`                            | The `/ui` dashboard (tree, panels, issues)                                             |
| `snoop-ui`                                    | The CLI and the package users install: `scan`, `check`, `init`                         |

Start as a single package with internal folders and split into a monorepo when a boundary hurts. Splitting early costs more than it saves.

> **Update (2026-12-26):** the repo is now a pnpm workspace (`packages/*`, `examples/*`) with a legacy root `src/` tree still tracked; see AGENTS.md section 7. Do not add packages beyond the existing set without a boundary that hurts.

### Data flow

1. **Scan (static):** parse source into ASTs; find components, props, imports and styling; build the manifest.
2. **Tag (dev only):** a Babel transform adds a source-location attribute to every JSX element so a clicked element maps to file, line and column. This is needed because React 19 removed the old `_debugSource` fiber field.
3. **Measure (runtime):** the browser agent reads real boxes, computed styles and matched CSS rules, and sends them to the server.
4. **Diagnose:** rules combine static facts and measurements into diagnostics.
5. **Present:** the dashboard renders the tree, geometry, skeleton and issues. `snoop scan` writes the same data to `components.json` for the static viewer.
6. **Edit (v1):** the panel sends an edit request; the writer applies an AST change, shows a diff, writes the file, and records an undo entry; the dev server hot-reloads.

### Manifest sketch

```json
{
  "version": 1,
  "tokens": { "--space-3": "12px" },
  "nodes": [
    {
      "id": "cmp:src/Card.tsx#Card",
      "kind": "component",
      "name": "Card",
      "file": "src/Card.tsx",
      "props": [{ "name": "title", "type": "string", "required": true }]
    }
  ],
  "edges": [
    {
      "from": "cmp:src/Page.tsx#Page",
      "to": "cmp:src/Card.tsx#Card",
      "relation": "renders",
      "confidence": "EXTRACTED"
    }
  ]
}
```

The node-and-edge shape with a confidence label (EXTRACTED for facts read from source, INFERRED for suggestions) is borrowed from how Graphify structures its graph. It also lets other tools read Snoop's output.

### Diagnostic sketch

```json
{
  "code": "token/near-match",
  "severity": "warning",
  "confidence": "INFERRED",
  "file": "src/Card.module.css",
  "range": { "start": { "line": 14, "col": 3 }, "end": { "line": 14, "col": 17 } },
  "message": "padding: 13px is close to --space-3 (12px).",
  "fix": { "kind": "replace", "text": "var(--space-3)" }
}
```

This mirrors how language servers report problems (range, severity, code, message, optional text edit), so a VS Code extension can reuse it later.

### Config sketch

```ts
import { defineConfig } from 'snoop-ui';

export default defineConfig({
  include: ['src/**/*.{tsx,jsx}'],
  tokens: ['src/styles/tokens.css'],
  providers: './snoop.providers.tsx',
  tolerance: { px: 1 },
  baseline: '.snoop/baseline.json',
});
```

## 4. Dependencies

Versions are intentionally omitted here: pin exact versions in the lockfile, test against the current and previous major of each peer, and record the tested range in the docs.

### Runtime dependencies

| Dependency                                                   | Used for                                                  | Stage                   | Risk and fallback                                                                                        |
| ------------------------------------------------------------ | --------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `react-docgen-typescript`                                    | Component names, props, types, defaults                   | MVP                     | Slow on very large TypeScript projects; cache results and fall back to `react-docgen` for plain JS       |
| `@babel/parser`, `@babel/traverse`                           | JSX parsing, tagging transform, skeleton tree             | MVP                     | Stable and widely used; tagging must stay fast in dev                                                    |
| `postcss`, `postcss-selector-parser`, `postcss-value-parser` | Parse CSS and CSS Modules, match selectors, read values   | MVP                     | Mature; edge cases in nested CSS and preprocessors need fixtures                                         |
| `tailwindcss` (peer)                                         | Map class names to values using the project's own theme   | MVP                     | v3 reads a config file; v4 moved theme into CSS (`@theme`). Support both and verify against current docs |
| `unplugin`                                                   | One plugin codebase for Vite, webpack, Rspack and esbuild | MVP (Vite), v1 (others) | Bundler API differences; Vite first, others by demand                                                    |
| `ws`                                                         | Browser-to-server channel for measurements and edits      | MVP                     | Small and stable; bind to `127.0.0.1` only                                                               |
| `chokidar`                                                   | File watching for incremental re-scan                     | MVP                     | Use the bundler's watcher where available                                                                |
| `axe-core`                                                   | Accessibility checks in the browser agent                 | v1                      | Loaded only when the check is enabled to keep the agent small                                            |
| `recast` or `magic-string`                                   | Edit source while preserving formatting                   | v1                      | The core risk of write-back; every edit path needs round-trip tests                                      |
| `zod` (or similar)                                           | Validate config, manifest and diagnostics                 | MVP                     | Keep it out of the browser bundle if size matters                                                        |
| `cac` or `commander`                                         | CLI argument parsing                                      | MVP                     | Either is fine; pick one and stay                                                                        |

### Peer dependencies

- `react` (the supported range to be decided and tested), `vite` (current and previous major), and `tailwindcss` when the project uses it.
- Next.js and webpack support arrive through `unplugin` in v1.

### Optional dependencies

- `playwright` for the headless `scan --measure` mode (static manifest with measured sizes). Optional so the default install stays small. Any Playwright or Storybook integration ships as a separate optional package, never in the core install (AGENTS.md section 12).

### Development dependencies

- `typescript`, `tsup` (build), `vitest` (tests), `changesets` (releases), `eslint`, `prettier`, `playwright` for end-to-end tests.

### Later-stage dependencies (to evaluate)

These support the Storybook-style features in section 5.11. None belongs in the core install.

- The existing Babel parser, reused to read `*.stories.tsx` files as plain data. No Storybook runtime package is needed.
- `playwright` (already optional) for interaction replay and visual snapshots, with pinned browsers.
- An image-diff library such as `pixelmatch` for visual snapshots, to be evaluated before adoption.
- Testing Library style DOM queries for interaction tests, to be evaluated before adoption.
- Rule: do not depend on Storybook packages; read stories as files so Snoop works whether or not Storybook is installed.

### Deliberately avoided

- Any AI SDK in the core install (AI, if added, lives in a separate package), and any analytics or crash-reporting SDK.
- Anything that makes outbound network calls at install or run time.
- Large UI kits in the dashboard bundle; use a small renderer and plain CSS so the tool itself stays easy to inspect.

### Dependency rules

1. **Few and boring.** Prefer widely used, actively maintained packages with permissive licenses.
2. **Pin and audit.** Lockfile committed; automated advisory checks in CI; review changelogs on major updates.
3. **License check in CI.** Fail the build on a license that conflicts with the project's chosen license.
4. **Bundle budget.** Set a size limit for the runtime agent and the client bundle, and fail CI when exceeded.
5. **No network in tests.** A CI job fails if the package makes an outbound request.
6. **Supply chain hygiene.** Two-factor on the npm account, provenance on published packages, and a small list of maintainers with publish rights.

## 5. Strategies

### 5.1 Scanner strategy

- Discover components through exports that return JSX, not by file name alone; include default and named exports and `forwardRef`/`memo` wrappers.
- Build the usage graph from imports plus JSX usage; mark ambiguous cases as INFERRED instead of hiding them.
- Cache per file by content hash; re-scan only changed files and their dependents.
- Handle failures per file: one unparsable file must produce a warning in the UI, never a crashed scan.
- Exclude `node_modules`, build output and test files by default, with a configurable ignore list.

### 5.2 Style resolver strategy

Two layers answer: which rules style this element, and where do I edit?

- **Runtime layer:** read the browser's stylesheets and test each rule against the element. This gives the real winning rule, overridden declarations and specificity, whatever tool produced the CSS.
- **Static layer:** map each source (inline object, Tailwind class, global rule, CSS Module rule) to a file and line, so every value carries a label like `padding 16px from .card in Card.module.css:12`.
- Treat a rule that styles many elements as shared: show how many places it affects before any edit.
- Dynamic class names (`clsx`, `cva`, ternaries) are read-only at first. Show them, label them, do not edit them.

### 5.3 Write-back strategy (v1)

- Order: inline styles, global CSS, CSS Modules, Tailwind. Each method ships only when its round-trip tests pass.
- Use AST edits, never string replacement. Preserve formatting and comments.
- Every edit: preview diff, apply, record undo. Undo must restore files byte for byte.
- Safety rails: dev only; writes confined to the project folder; refuse when the target file changed on disk since the scan; warn on a dirty git tree; suggest working on a branch.
- Snap to token: if a typed value is near a token, offer the token rather than creating a one-off value.

### 5.4 Issues engine strategy

- Each rule is a small function over the manifest and style data that returns diagnostics. Rules are independent and individually switchable.
- Every diagnostic has severity, confidence and, where unambiguous, a fix.
- **MVP rules:** hardcoded value matches a token; hardcoded value near a token (nearest-number search); undefined variable with a did-you-mean (string distance).
- **0.2 rules:** layout/proximity (measured element proximity) and style/redundant-rules (duplicate CSS declarations), pulled forward from v1 as read-only diagnostics.
- **v1 rules:** duplicate token definitions, token overridden locally, global selector leaking in, missing required props, render errors, console errors, failed images, zero-size or overflowing elements, accessibility and contrast.
- **Shared-library hint:** gated by an app-size score (component count and number of distinct hardcoded values), with user-configurable thresholds so small pages are never nagged.
- Keep false alarms rare: measure the false-positive rate on the test corpus every release and treat a rise as a bug.
- Reuse existing linters where they fit (for example Stylelint for generic CSS rules) and write custom rules only for what is unique to Snoop.

### 5.5 Performance strategy

- Budget: a first scan of a 500-component app finishes in seconds to low tens of seconds; incremental scans in under a second. Measure on the real-repo corpus.
- Run parsing in worker threads or processes for large repos.
- Lazy-load the heavy checks (accessibility, screenshots) so the dashboard opens fast.
- The browser agent must have negligible cost to the host app and must not exist in production builds.

### 5.6 Security and privacy strategy

- Bind the server to `127.0.0.1`; reject requests with unexpected origins; use a per-session token for write endpoints so a random web page cannot trigger edits.
- Apply `apply: 'serve'` so the plugin never runs in production builds; add a build check that the runtime agent and tagging attributes are absent from production output.
- No telemetry, no network calls. Add a CI test that fails on any outbound request.
- Publish a short security policy and a private channel for reports.

### 5.7 Testing strategy

| Layer       | Tests                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------ |
| Scanner     | Golden-file tests: fixture project in, expected manifest out                                     |
| Resolver    | Fixtures for each styling method, including Tailwind v3 and v4                                   |
| Rules       | One fixture per rule, with positive and negative cases                                           |
| Measurement | Parity tests comparing Snoop's numbers with the browser's own values                             |
| Write-back  | Round-trip tests: edit then diff must touch only the intended lines; undo must be byte-identical |
| End to end  | Playwright runs against the demo app and real-repo corpus                                        |
| Safety      | Production build contains no Snoop code; no outbound network calls                               |

Maintain a **real-repo corpus** of 5 to 10 open-source React projects across Vite, Next and webpack. Run it on every release.

### 5.8 Release strategy

- `0.x` until v1; semver after. Changesets for versioning and a public changelog.
- Publish a `0.0.1` placeholder early to reserve the name; real releases begin with `0.1` after the MVP beta.
- Use npm provenance, a documented release checklist, and a canary tag for testing before stable.
- Decide the license (MIT or Apache 2.0) before the first real publish.

### 5.9 Adoption strategy

1. **Beta with 5 to 10 real teams** before `0.1`; collect false positives and setup friction.
2. **Lead with `snoop check` in CI** for tech leads, and the `/ui` view for designers; they are different buyers of the same tool.
3. **Show, do not tell:** a 60-second demo that installs Snoop on a real repo and fixes one conflict.
4. **Interoperate:** export a manifest others can read, and a report that pastes into tickets.
5. **Be honest in comparisons** with Onlook, react-rewrite and Storybook; position on diagnosis, local-first operation and package-inside-the-project.
6. **Open source** with clear contribution guides and good-first-issues built from the rule list; rules are an easy way for others to contribute.

### 5.10 AI strategy

> **Update (2026-12-26):** roadmap 0.11 (contextual agent/AI) and 0.10 (Git fetch/pull/push) are deferred and not authorized. AGENTS.md principle 3 and section 12 apply until an explicit decision amends them.

- Not in the MVP or v1. Whether AI ever joins core is undecided; the default is a separate opt-in package.
- Consider a separate opt-in `@snoop-ui/ai` package only when users repeatedly ask for explanations or fixes that rules cannot provide, many issues remain unfixable automatically, and a real case corpus exists to evaluate suggestions.
- If built: off by default, bring-your-own key or a local model, limited to explaining issues and proposing fixes for ambiguous cases; every suggestion passes through the same diff preview, undo and deterministic validation.
- A cheap earlier step: keep the JSON output clean so a user's own assistant can read it, with no AI inside Snoop.

**AI features under consideration (later, opt-in)**

| AI feature                                                                             | Seen in                                                            | Difficulty                                                | Fit                                                                |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------ |
| MCP server exposing `components.json` and diagnostics to the user's own assistant      | Storybook 10.1 (experimental component manifest for Storybook MCP) | Easy                                                      | Cheapest first step; needs no AI inside Snoop                      |
| Plain-language explanations of issues, for designers                                   | Rare in competitors                                                | Easy                                                      | Strong fit with the plain-language goal                            |
| Proposed fixes for cases rules cannot handle (dynamic `clsx` classes, ambiguous rules) | Onlook                                                             | Medium                                                    | Fits if every proposal goes through diff, undo and rule validation |
| Generated sample props and variants for components that cannot render yet              | Rare                                                               | Medium                                                    | Directly addresses the sample-props problem                        |
| Natural-language style edits mapped to token-aware changes                             | Onlook                                                             | Medium                                                    | Possible once write-back is solid                                  |
| Retry or repair when an edit fails to apply                                            | Onlook (self-healing tool call)                                    | Medium                                                    | Later                                                              |
| Generated component tests                                                              | None found                                                         | Medium to hard                                            | Fits the testing track in 5.12                                     |
| Code coverage                                                                          | Medium to hard                                                     | Reuse the test runner's coverage rather than building one | Later                                                              |

Conditions whenever AI ships: a separate package, off by default, the user's own key or a local model, no code leaves the machine without an explicit opt-in, every output passes through the diff preview, undo and deterministic checks, and scanning and measuring stay deterministic.

### 5.11 Storybook-style features strategy

- **Repo-native, not a Storybook clone.** Snoop derives the catalog and canvas from the repo with no stories to write, and differentiates on real geometry, style provenance, and deterministic diagnostics. Interop with existing stories is optional; do not try to rebuild Storybook's entire docs and add-on ecosystem.
- **Order by cost and demand.** Cheapest first: reading existing stories as variants and sample props (it turns Storybook users into Snoop users), then a controls panel (preview only, never writes to source, building on the prop-override preview), then the actions log and generated docs pages, then module and API mocking, the hosted static site and the add-on API. Most expensive last: interaction tests and local visual snapshots.
- **Separate opt-in packages.** For example `@snoop-ui/stories` and `@snoop-ui/snapshots`, so the core stays small, local and AI-free.
- **Gate.** Controls and prop-override previews ship with CW-1/CW-2 as part of the workbench, not after a separate v1 milestone. Revisit the earlier decision to leave pixel-perfect visual regression out before building snapshots.
- **Interop rules.** Read story files as data through the AST and never execute story code in the scanner. Skip unreadable stories with a warning. In the first version, never write to story files. Ship a short Storybook interop guide with the stories reader.

### 5.12 Component testing features strategy

Snoop can test components without stories, because it already scans and measures every component. These are features for users' components, separate from Snoop's own test suite in 5.7.

| Feature                                                                                                                                               | Difficulty     | Notes                                                                                                                         | Stage |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----- |
| Health checks per component: renders without error, no console errors, no accessibility violations (`axe-core`), no zero-size or overflowing elements | Easy to medium | Zero-config checks generated from the scan; run by `snoop check` in CI; needs a headless browser in CI (Playwright, optional) | CW-3  |
| Run checks button in `/ui` with pass or fail per component                                                                                            | Easy           | Comparable to Storybook's test widget, applied to health checks                                                               | CW-3  |
| Geometry and style baselines: store measured sizes, spacing and resolved tokens per component and fail CI when they change beyond a tolerance         | Medium         | Compares numbers, not pixels, which avoids most flakiness from fonts and animation                                            | v1    |
| Pixel visual snapshots                                                                                                                                | Medium         | Playwright plus an image diff, opt-in; flaky without pinned browsers and fonts                                                | Later |
| Run existing Storybook `play` functions and Testing Library tests                                                                                     | Medium         | Reuses tests teams already have; CW-3 starts with Vitest/Jest filtered to the component's file                                | CW-3  |
| Record and replay interactions                                                                                                                        | Hard           | Needs a robust element-selection strategy                                                                                     | Later |
| Test matchers for Vitest or Playwright, for example `expectNoSnoopIssues(Component)`                                                                  | Medium         | Lets existing suites assert on Snoop diagnostics                                                                              | Later |
| Code coverage                                                                                                                                         | Medium to hard | Reuse the test runner's coverage rather than building one                                                                     | Later |

- Prefer numeric baselines over pixel diffs; they are cheaper and less flaky.
- Store baselines in the repo (for example `.snoop/baselines.json`) so changes show up in code review.
- Keep the headless browser optional: `snoop check` can run on static data alone, with browser-based checks as an upgrade.

## 6. Documentation plan

### Docs site map

| Section                 | Contents                                                                                             | Ships with            |
| ----------------------- | ---------------------------------------------------------------------------------------------------- | --------------------- |
| Quickstart              | Install, add the plugin, open `/ui`, in under 5 minutes                                              | MVP                   |
| Concepts                | Manifest, diagnostics, confidence labels, baseline, dev-only model                                   | MVP                   |
| Styling guides          | One page each: inline, Tailwind (v3 and v4), global CSS, CSS Modules; what is read, what is editable | MVP, expanded in v1   |
| Rules reference         | One page per rule using the template below                                                           | MVP, grows with rules |
| CLI reference           | `scan`, `check`, `init`, flags, exit codes                                                           | MVP, `check` in v1    |
| Config reference        | Every option with defaults and examples                                                              | MVP                   |
| Schema reference        | Manifest and diagnostic formats, versioning policy                                                   | MVP                   |
| Editing guide           | Safety model, preview, undo, what cannot be edited                                                   | v1                    |
| CI guide                | Running `snoop check`, baselines, failing builds                                                     | v1                    |
| Troubleshooting         | Plain-language errors and fixes (for example: couldn't find the source for an element)               | MVP                   |
| Security and privacy    | What runs, what is written, what never leaves the machine                                            | MVP                   |
| Contributing            | Setup, writing a rule, test fixtures                                                                 | MVP                   |
| Changelog and migration | Per release                                                                                          | Every release         |

### Rule page template

1. Rule code and one-sentence purpose
2. Why it matters
3. Bad example and good example
4. When it fires, and when it deliberately does not
5. Severity and confidence
6. Whether an automatic fix exists, and what it changes
7. How to configure or mute it

### Documentation quality bar

- **Docs as tests:** code samples in the docs run in CI against the demo app.
- Every error message links to a troubleshooting entry.
- Write for two readers: a developer who wants exact detail, and a designer who wants plain words. Keep a short glossary (token, cascade, specificity, baseline).
- Version the docs with the package; the schema reference states which version of the manifest each release writes.

## 7. Risk register

| Risk                                                        | Likelihood | Impact    | Mitigation                                                                               |
| ----------------------------------------------------------- | ---------- | --------- | ---------------------------------------------------------------------------------------- |
| React 19 source-location changes break click-to-source      | Medium     | High      | Own Babel tagging attributes; test against React 18 and 19                               |
| Tailwind v4 CSS-first theme breaks the class resolver       | Medium     | High      | Resolve through Tailwind's own APIs; fixtures for v3 and v4; verify against current docs |
| **layout/proximity and style/redundant-rules false alarms** | Medium     | Medium    | Confidence labels, baseline, false-positive metric on the corpus                         |
| Write-back mangles formatting or edits wrong lines          | Medium     | Very high | AST edits, round-trip tests, preview and undo, ship per styling method                   |
| False alarms erode trust                                    | High       | High      | Confidence labels, baseline, false-positive metric on the corpus                         |
| Dynamic class names cannot be edited                        | High       | Medium    | Read-only label; document the limit                                                      |
| Competitors (Onlook, react-rewrite) move into diagnosis     | Medium     | Medium    | Lead with the issues engine and interoperability; stay fast and small                    |
| Large repos make scans slow                                 | Medium     | Medium    | Cache, incremental scans, worker processes, performance budget                           |
| Server abused from a web page                               | Low        | High      | Localhost only, origin checks, per-session token on writes                               |
| Name conflict or trademark issue with Snoop                 | Low        | Medium    | Check domain, GitHub org, npm scope and trademarks before publishing                     |
| Single-maintainer burnout                                   | Medium     | High      | Keep scope tight, document decisions, recruit contributors via rules                     |

**Added risks from the Storybook-style scope**

- **Scope creep dilutes the diagnosis focus** (medium likelihood, high impact): gate these features behind the v1 exit criteria and real demand, and ship them as separate packages.
- **Half-built Storybook features invite unfavourable comparison** (medium, medium): ship the cheap ones first and label them as previews.
- **Story files vary** (CSF versions, decorators, loaders), so the reader may misparse them (medium, medium): skip what cannot be read with a warning, and test against real story files.
- **Visual snapshots and interaction tests are costly to maintain** (high, medium): keep them optional with pinned browsers, and build them last.

**Added risks for AI and testing**

- **Flaky checks erode trust** (high likelihood, high impact): prefer numeric baselines to pixel diffs, pin browsers, and allow tolerances and mutes.
- **AI suggestions are wrong or expose code** (medium, high): keep AI in a separate opt-in package, validate every proposal deterministically, and require explicit consent before any code leaves the machine.
- **CI needs a headless browser** (medium, medium): keep browser-based checks optional and let `snoop check` run on static data alone.

## 8. Success metrics

**MVP**

- Finds at least 95% of components on the test corpus
- Numbers match browser DevTools on all parity tests
- Fewer than 1 in 10 beta warnings is a false alarm
- Setup in under 5 minutes

**v1**

- Edits change only the intended lines in every round-trip test; undo is byte-identical
- Works at least one Vite, one Next and one webpack project in the wild
- A handful of external teams running `snoop check` in CI

**Ongoing**

- Weekly installs and returning users
- Share of diagnostics muted or dismissed (a high share signals noisy rules)
- Median time from install to first useful finding

## 9. Open decisions

1. **License:** MIT or Apache 2.0.
2. **Supported React range** and minimum Vite version.
3. **Package naming:** single `snoop-ui` package or a scoped monorepo from day one; check that `@snoop-ui` is available on npm.
4. **Tailwind v4 approach:** which Tailwind APIs to rely on, after reading current docs.
5. **Static manifest fields:** whether rendered measurements are included by default or only with `--measure`.
6. **Figma add-on:** offline-only (pasted or exported design data) or token-based live fetch, kept in a separate package either way.
7. **First beta cohort:** who the 5 to 10 teams are and how they are recruited.
8. **When to revisit AI:** agree the trigger conditions in section 5.10 now so the decision is not made under hype.

**Added decisions for the Storybook-style features**

- Which feature ships first. Recommendation: reading existing stories, then the controls panel.
- Whether these are separate opt-in packages or entries inside `snoop-ui`. Recommendation: separate packages.
- Whether basic local visual snapshots are in scope at all, given the earlier decision to leave pixel-perfect visual regression out.

**Added decisions for AI and testing**

- Whether and when AI ships, and which step comes first: an MCP server over the manifest, or plain-language explanations.
- Where geometry baselines are stored and how tolerances are configured.
- Whether `snoop check` needs a headless browser in CI or can run on static data only, with browser checks optional.
