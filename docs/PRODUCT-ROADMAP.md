# Snoop Product Roadmap

> **Status:** The single source for Snoop's product roadmap and release sequence. AGENTS.md, handbook.md and the plan documents point here instead of keeping their own release lists.  
> **Last updated:** 2026-12-29  
> **Current release line:** 0.6.x (0.6.5 published). Next: 0.7.0, Component Laboratory, on the `next` branch.  
> **Repository:** rubyaj24/snoop-ui  
> **Reconciliation (2026-12-26):** This roadmap is adopted as the product sequencing document, with the constraints in the AGENTS.md decision log (2026-12-26). AGENTS.md wins where they conflict.
>
> - CW-1 (three-pane `/ui`) and CW-3 (per-component tests) already shipped, so the section 14 checklist starts from the existing workspace rather than rebuilding it.
> - The section 7 technical stack is **proposed, not adopted** where it conflicts with AGENTS.md: React + Vite + Tailwind workspace UI, Fastify, SQLite, and Electron are not adopted. The dashboard stays Preact + plain CSS on the Connect + `ws` server.
> - Releases 0.10 (Git workflows) and 0.11 (contextual agent) are **deferred** pending an explicit amendment of AGENTS.md principle 3 (no AI, no outbound network calls).
> - Playwright and Storybook integrations must be separate optional packages, not part of the core install.
> - The older 0.6 cascade/impact/diff work is implemented (shipped in 0.5.0), not "to be scheduled".
>
> **Purpose:** A staged, achievable plan for building Snoop through complete release outcomes rather than trying to ship the entire product vision at once.

---

## 1. Product vision

**Snoop — The visual workspace for your codebase.**

Snoop is a local-first, deterministic visual intelligence workspace for frontend codebases. It helps developers understand how their applications are structured, discover patterns and relationships, identify duplication and inconsistencies, and inspect how source code translates into rendered interfaces.

Snoop connects source code, component architecture, runtime behaviour, styles, design tokens and diagnostics through an interactive visual workspace.

Much of this intelligence already exists as scanner output, rules and runtime measurements. The direction from here is to make it visible, connected, comparable and more useful, not to build a second analysis engine.

It connects four things that are usually disconnected:

1. Source code and component architecture.
2. Actual rendered UI and runtime behavior.
3. Styles, design tokens and visual measurements.
4. Developer workflows: testing, source changes and Git.

Snoop is not just a React component inspector, Storybook replacement, AI prompt-to-UI generator, DOM-only visual editor or diagnostics dashboard. Its central experience is a local /ui workspace where developers explore the application, isolate components, inspect rendered output, test states, understand source and make reviewed changes.

### Product principles

- **Brownfield-first:** installing Snoop into an existing repository is a first-class workflow. Creating a new project is also supported.
- **npm-first, workspace-led:** project integration is delivered through npm/CLI packages; the local web workspace is the main product interface.
- **Local-first:** core scanning and inspection work locally. No telemetry or mandatory cloud service.
- **Framework-aware, not React-locked:** React is the reference implementation first; the architecture permits additional framework adapters.
- **No AI in core:** discovery, analysis, diagnostics and intelligence work deterministically and locally. AI, if introduced later, is optional and consumes evidence that Snoop generated.
- **Evidence-based intelligence:** every finding shows why it was reported. Similarity is not proof of duplication, and a recommendation never silently becomes a source change.
- **Review before write:** source modifications, package changes and Git operations are visible and explicitly approved.
- **Integrate rather than reinvent:** use established tools for testing, stories and Git where appropriate.
- **Capability transparency:** show what Snoop can inspect accurately, what requires setup and what is unsupported.

---

## 2. Product delivery model

Snoop has three layers. They work together; they are not competing choices.

### A. npm package and CLI — project integration

Installed in the target repository.

Responsibilities:

- Detect project technologies and workspace structure.
- Run static analysis and build the project manifest.
- Connect supported framework and bundler integrations.
- Start and manage the local Snoop service.
- Expose the local workspace at /ui.
- Watch relevant source changes during development.

### B. Local web workspace — primary user experience

Served locally by Snoop and opened in the developer's browser.

Responsibilities:

- Application and route explorer.
- Component tree and component inventory.
- Component laboratory and isolated previews.
- Live visual canvas and runtime inspector.
- Testing and quality results.
- Source navigation and change review.
- Contextual agent interface.
- Repository and Git workflows.

The workspace must not depend on the target application using Vite. Snoop's own UI may use Vite, while target-project integrations remain separate.

### C. Optional desktop application — later

A desktop shell may eventually improve:

- Multi-repository and project switching.
- Terminal and process management.
- Browser/session management.
- Native filesystem workflows.
- Cross-project workspaces.

**Decision:** Do not make Electron a prerequisite for the next releases. First prove the npm integration and local web workspace. Reuse the same workspace and local service if a desktop shell is introduced later.

---

## 3. Target workspace experience

The main workspace should use a three-panel layout.

### Left — Explorer

Provide two complementary navigation modes.

**Application view**

- Applications and workspaces.
- Routes, pages and layouts.
- Component hierarchy.
- Rendered component instances.
- Navigation between source definitions and usages.

**Component view**

- All discovered component definitions.
- Reusable components and usage counts.
- Variants and stories.
- Unused-component candidates.
- Components with findings.
- Recently inspected components.
- Similar components and component groups.
- Dependency relationships.

Do not conflate a component definition, a source usage and a runtime-rendered instance. They are separate entities and should be navigable.

### Center — Visual workspace

The central canvas is the main working area:

- Live application preview.
- Isolated component preview.
- Variant and state selection.
- Interactive component behavior.
- Responsive viewport sizes.
- Element selection and highlighting.
- Rulers, guides and measurement overlays.
- Box-model and spacing visualization.
- Geometry, alignment, typography, radius, border and shadow inspection.
- Screenshot capture and comparison.
- Side-by-side component and instance comparison.
- Visual clusters and consistency overlays.

### Right — Inspector

Context-sensitive tabs:

- **Props:** declared and runtime props, editable controls where safe.
- **Data:** actual or mock data and state.
- **Styles:** computed styles and source declarations.
- **Layout:** box model, dimensions and positioning.
- **Design:** tokens, typography, colors and spacing.
- **Source:** file, line, exports and usages.
- **Dependencies:** imports, providers and component relationships.
- **Accessibility:** semantic and accessibility findings.
- **Events:** supported interactions and event information.
- **History:** observations and changes.
- **Intelligence:** similarity evidence, style differences, usage relationships and design-token deviations for the selection.

Workspace-wide tools should include Select, Measure, Inspect, Responsive preview, Interact, Screenshot, Test, Ask agent and Source control.

The interface should prioritize the explorer, canvas and inspector. Avoid turning the workspace into a crowded admin dashboard.

### Workspace-level Intelligence view

A route that gives a project-wide overview: duplication candidates, design-system inconsistencies, style duplication, dependency relationships, unused-component candidates and visual patterns. It is a presentation layer over the same finding model the explorer, canvas and inspector use, not a separate dashboard or subsystem. Every entry links back to the component, usage, rendered instance and source.

---

## 4. Component isolation and Storybook strategy

Component isolation is a major capability, but automatic isolation is not always possible. Components may depend on providers, routing, application state, context, hooks, APIs or parent layout.

Build an **Isolation Engine** that:

1. Resolves the component definition and its dependencies.
2. Detects available props, types and defaults.
3. Identifies required providers and context.
4. Builds a controlled preview harness where possible.
5. Allows mock data and scenario setup.
6. Reports missing dependencies and unsupported cases.

### Native Snoop isolation

- Works without a .storybook directory.
- Generates preview harnesses where safe and feasible.
- Exposes props and mock data controls.
- Supports variants and saved scenarios.
- Explains when application context is required.

### Storybook integration

Storybook is an optional integration and a source of component stories, not a mandatory runtime dependency.

- Detect existing Storybook configuration.
- Discover CSF stories and component metadata.
- Reuse decorators, loaders, mocks and providers where supported.
- Link stories to component definitions.
- Offer initialization only with developer approval.
- Never overwrite an existing Storybook configuration.
- Keep Storybook execution and Snoop's own isolation capabilities clearly distinguished.

---

## 5. Feature domains

| Domain                  | Responsibility                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project intelligence    | Detect frameworks, bundlers, languages, workspaces and project structure                                                                                                                         |
| Static analysis         | Parse source, discover components, usages, dependencies and styles                                                                                                                               |
| Runtime inspection      | Observe rendered DOM, geometry, computed styles and interactions                                                                                                                                 |
| Component laboratory    | Isolate components, edit props, create variants and scenarios                                                                                                                                    |
| Visual inspection       | Measure layout, inspect styles, compare screenshots and view responsive output                                                                                                                   |
| Testing orchestration   | Integrate component, browser, visual and accessibility tests                                                                                                                                     |
| Codebase intelligence   | Discover component similarities, structural and style duplication, design inconsistencies, dependency patterns and unused candidates. Connect each finding to source, usage and runtime evidence |
| Source editing          | Propose and apply reviewed source changes                                                                                                                                                        |
| Agent                   | Explain, plan and propose context-aware changes using Snoop evidence                                                                                                                             |
| Source control          | Git status, diff, staging, commits, branches, fetch, pull and push                                                                                                                               |
| Development environment | Manage local dev processes, terminal output and build/test commands                                                                                                                              |

---

## 6. Release roadmap

This is the product release sequence. It intentionally changes the sequencing of the older 0.x feature roadmap so the workspace becomes useful before more analysis features are added.

**Progression at a glance:**

1. **0.6 Workspace Foundation:** reliable project understanding.
2. **0.7 Component Laboratory:** component exploration, isolation and calm-by-default diagnostics (baseline).
3. **0.8 Visual Inspection:** visual comparison, responsive inspection and consistency views.
4. **0.9 Visual Codebase Intelligence:** similarity, clustering and one connected intelligence view.
5. **0.10 Repository Workflow:** development and repository operations (deferred, see the status note).
6. **0.11 Contextual Agent:** optional assistance grounded in Snoop's evidence (deferred, see the status note).
7. **1.0 Stable Visual Developer Platform.**

These are milestone targets, not deadlines. Do not advance a release because a calendar date has arrived; advance when its release gate is met.

### 0.6.0 — Workspace Foundation

**Outcome:** A developer can install Snoop in a supported existing React project and explore its component structure through a coherent /ui workspace.

Scope:

- Redesign the workspace shell.
- Establish the three-panel explorer, canvas and inspector layout.
- Add application/component navigation modes.
- Improve component tree and search.
- Distinguish component definitions, usages and rendered instances.
- Link component selections to source locations.
- Connect the existing scanner, manifest, runtime and diagnostics to the new UI.
- Improve project detection and explain detected capabilities.
- Preserve working inspector functionality while migrating the interface.

**Release gate:**

- Install into a supported existing React project.
- Start the project's normal development workflow and open Snoop.
- Navigate the component tree and find a component's source and known usages.
- Select rendered elements where runtime mapping is available.
- Existing scanner and runtime features remain covered by tests.

Not the goal: universal framework support, Electron, full visual editing or a complete AI agent.

**Shipped:** 0.6.0 (2026-12-26), then fix releases 0.6.1, 0.6.2 and 0.6.3 (2026-12-29). See the root `CHANGELOG.md`.

### 0.6.x patch releases

Patch releases stay on stable `master`. Each item has a stable ID (G = gates, C = compatibility, F = fixes, H = housekeeping) for commits and changesets, the evidence for it, and the check that proves it done.

#### 0.6.4 — gates and correctness

**Status:** all items done on `master` (2026-12-30); release pending.

**Outcome:** every gate in AGENTS.md section 11 runs in CI and actually exercises the published packages, the supported range is tested at its endpoints, rules that report nothing or the wrong thing are fixed, and stale dependencies, exports and packages are removed. Gates and C1–C2 land first so later fixes are covered. C1 is the most urgent: it may break `next build` on a version the peer range claims.

| ID  | Item                                           | Evidence                                                                                                                                                                                                                                                    | Done when                                                                                                                                                                                                                         |
| --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Vite production-build safety                   | Only Next has a production check (`scripts/check-next-production.mjs`)                                                                                                                                                                                      | A check builds `demo-vite` and `demo-legacy` and fails on `data-snoop-src`, the agent URL or `@snoopui` code in `dist/`; wired into `pnpm check` and CI; verified to fail without `apply: 'serve'`                                |
| G2  | Performance budget                             | AGENTS.md section 11 requires a 500-component synthetic project; none exists                                                                                                                                                                                | A CI job generates it in a temp dir, times a cold and an incremental scan, and fails past the budget. Open decision: budget values, set from the first CI measurement                                                             |
| G3  | publint per package                            | `pnpm check` runs publint at the workspace root, so all nine "exports field is ignored" warnings are about the root manifest                                                                                                                                | Each of the seven public packages is linted and clean                                                                                                                                                                             |
| G4  | Wire `attw`                                    | The script exists but is not in `pnpm check` or CI (AGENTS.md section 8)                                                                                                                                                                                    | CI runs `attw --profile esm-only` on all seven packages, or the script is removed                                                                                                                                                 |
| G5  | Node 22 compatibility leg                      | Every CI job uses Node 24                                                                                                                                                                                                                                   | A Node 22.18 job runs build, test, `verify:pack` and the quickstart e2e                                                                                                                                                           |
| C1  | Next.js 16                                     | In the peer range, untested. Next 16 builds with Turbopack by default; the 0.6.3 production fix only hooks webpack. Not yet reproduced                                                                                                                      | `next:e2e`, `next:e2e:turbo` and `next:prod-check` pass on Next 16, or 16 leaves the peer range (C3)                                                                                                                              |
| C2  | Replace `next lint`                            | Deprecated, removed in Next 16                                                                                                                                                                                                                              | demo-next lints with the ESLint CLI on Next 15 and 16                                                                                                                                                                             |
| F1  | `render/error` never fires                     | No path delivers render errors to the rule                                                                                                                                                                                                                  | A throwing component in demo-vite shows the finding in Quality; positive and negative fixture                                                                                                                                     |
| F2  | `prop/missing-required` is wrong               | Reported during 0.6.3 triage                                                                                                                                                                                                                                | Demo shows only true findings; fixtures for defaulted, spread and optional props                                                                                                                                                  |
| F3  | `a11y/axe` on Next                             | axe-core loads only in the Vite adapter                                                                                                                                                                                                                     | demo-next `/rules/a11y` shows an `a11y/axe` finding for the selection                                                                                                                                                             |
| F4  | "App connected" counts every agent             | The canvas preview's agent counts as an app connection                                                                                                                                                                                                      | Only the app inspector's agent counts; client unit test                                                                                                                                                                           |
| F5  | `component/extract-candidate` stability        | Fingerprint uses a shifting ordinal; no cap; manifest changes with thresholds (AGENTS.md section 9)                                                                                                                                                         | Unrelated blocks leave fingerprints unchanged; list is capped; changing thresholds leaves `manifest.json` byte-identical                                                                                                          |
| F6  | Unresolved tsconfig `extends` is silent        | Path aliases then fail without a warning                                                                                                                                                                                                                    | A fixture with a bad `extends` gets a scan warning and the scan completes                                                                                                                                                         |
| H3  | `next-env.d.ts` churn                          | Every Next build rewrites it                                                                                                                                                                                                                                | Committed in regenerated form or gitignored                                                                                                                                                                                       |
| G6  | Smoke test calls entry points                  | `verify:pack` only imports each package, so `@snoopui/unplugin` passed while both exports throw                                                                                                                                                             | The installed tarballs create the Vite plugin and run a `vite build`, call `withSnoop({})`, and run `snoop --version` and `snoop scan`                                                                                            |
| G7  | Unused-dependency check                        | `@snoopui/core` lists `react-docgen-typescript`, `cac` and `postcss-value-parser` and imports none; `adapter-vite` lists `@snoopui/unplugin` and never imports it                                                                                           | A script in `pnpm check` fails when a public package's `dependencies` entry is not imported by its source or entry files (no new dependency)                                                                                      |
| G8  | No placeholder tests in published packages     | `runtime` and `unplugin` have only `placeholder.test.ts`; `test:coverage` measures only `core` and `adapter-next`                                                                                                                                           | Each public package has a real test of its entry point, and coverage covers every public package                                                                                                                                  |
| G9  | Config keys have an effect                     | `providers` and `baseline` are accepted and read nowhere                                                                                                                                                                                                    | A test fails when a config key is neither used by code nor marked reserved in both the schema and `docs/config.md`                                                                                                                |
| H5  | Drop the unused `@snoopui/unplugin` dependency | Listed by `adapter-vite` and `adapter-remix`, imported by neither; every Vite user installs `unplugin` and three `@babel/*` packages for nothing                                                                                                            | Removed; `verify:pack` and the quickstart e2e pass                                                                                                                                                                                |
| H6  | Drop unused core dependencies                  | See G7; `react-docgen-typescript` also expects `typescript` as a peer                                                                                                                                                                                       | `react-docgen-typescript`, `cac` and `postcss-value-parser` removed from `@snoopui/core`; install size recorded before and after                                                                                                  |
| H7  | Dead `exports` entries                         | `@snoopui/cli` exports `./src/cli/init.*` and `./src/cli/scan.*` and `adapter-vite` exports `./src/client/tree.*`, all pointing at files that are not built; `./src/vite.*` duplicates `.`; the CLI description lists a `check` command that does not exist | Entries removed (none could resolve, so nothing breaks); description fixed; `attw` (G4) passes                                                                                                                                    |
| H8  | Retire `@snoopui/unplugin`                     | A published placeholder whose exports throw; AGENTS.md defers other bundlers until the workbench is stable                                                                                                                                                  | Package marked `private`, removed from the changesets fixed group and publishing, AGENTS.md sections 5 and 7 updated; owner runs `npm deprecate` on all published versions. The folder stays until real multi-bundler work starts |

**Release gate:** `pnpm check` green locally and in CI, including the new jobs; changesets and root `CHANGELOG.md` updated.

#### 0.6.5 — support policy

**Status:** C3 and C4 done. C3 decision: keep `^15.0.0 || ^16.0.0` for backward compatibility, make Turbopack dev work on 15.0–15.2 through `experimental.turbo`, and test 15.0, 15.5 and 16 in CI. H1 done: dev-tooling advisories fixed with overrides; the 14 `demo-legacy` Vite 6.3.1 advisories are listed in `auditConfig.ignoreGhsas` with the reason.

| ID  | Item                      | Done when                                                                                                                                                                                                                   |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C3  | Next.js peer range        | Decided from C1. Next 15.0–15.2 lack the top-level `turbopack` key, so `next dev --turbo` gets no tags there. Open decision: `^15.3.0 \|\| ^16.0.0` (if C1 is green) or `^15.3.0`. Narrowing is called out in the changelog |
| C4  | "Supported versions" doc  | `docs/README.md` lists each tested Node, React, Vite, Tailwind and Next version and the CI job that tests it; anything else in a peer range is "expected to work, not tested"                                               |
| H1  | Dev-dependency advisories | `pnpm audit` (dev included) shows only documented `demo-legacy` Vite 6.3.1 entries; the eslint (`cross-spawn`, `minimatch`) and `@preact/preset-vite` (`domutils`, `css-what`) chains are updated or overridden             |

**Owner action (H4):** delete the `NPM_TOKEN` repository secret and revoke the token on npmjs.com. Publishing uses OIDC.

### 0.7.0 — Component Laboratory

**Outcome:** Developers can explore and interact with components independently.

Scope:

- Component isolation engine.
- Props and data controls.
- Default and detected variants.
- Loading, error, empty, disabled and other states where reproducible.
- Mock data and saved scenarios.
- Provider/context detection and configurable wrappers.
- Isolation capability and limitation reporting.
- Storybook discovery and integration.
- Optional Storybook initialization with approval.

**Workbench slices in this release:** CW-2 (prop overrides, class/style previews, then source write-back) and the providers/fixtures half of CW-4. Source write-back is user-triggered only and ships with every AGENTS.md rail: preview diff, byte-for-byte undo, stale-file refusal, dirty-git warning, dev-only; each rail has a test that fails without it, and write-back gets its own design document before code. Also: make axe-core (654 kB) an optional peer with a "not installed" hint, since it changes install instructions.

**Next.js isolated canvas:** today the canvas exists only with Vite; Next.js falls back to the whole-app view. The chosen approach is a dev-only route in the app: `snoop init` offers, as a `[snoop]` step applied only after confirmation or `--yes`, to add `app/__snoop/canvas/page.tsx` (App Router), a client page that mounts the selected component through a generated module map. Next compiles it with the app's own config, CSS, fonts and images, so the canvas renders like the app. Rejected: bundling the component in the Snoop server (renders differently from the app; AGENTS.md rules out new bundler support) and mounting into an existing page (Next splits code per route, so most components cannot load).

- First step: a short design document covering the module map (generated file vs. per-file dynamic import), how client components are detected and how a server component that cannot be mounted alone is reported, how the route stays out of production builds, and how a user removes it.
- Needs an AGENTS.md decision-log amendment before code: `snoop init` may today write only `snoop.config.ts` and the layout agent tag.
- Release gate: the route is absent from `next build` output (extend `next:prod-check`), the canvas renders a client component from the demo with its CSS, an unsupported component shows a plain limitation message, and the same canvas protocol and agent work for both adapters.

**Baseline foundation (calm by default):** apply `.snoop/baseline.json` so known findings are hidden by default with a visible "N known" count, newly introduced findings are shown, and fingerprints stay stable across line shifts. This lands before the intelligence features add findings. CLI enforcement (`snoop check`, `--update-baseline`) stays in 0.9 unless it fits without expanding this release.

Prereleases run on a `next` branch in changesets pre mode under the `next` dist-tag; 0.6.x stays stable.

**Release gate:** Select a supported component and open an isolated preview; change supported props/data and see the preview update; reuse existing Storybook stories when available; clearly report components that cannot be isolated automatically.

### 0.8.0 — Visual Inspection and Responsive Testing

**Outcome:** Developers can inspect actual rendered UI, understand where its visual properties come from, and visually compare and understand inconsistencies across the application.

Scope:

- Live DOM selection and element hierarchy.
- Rulers, guides and measurement overlays.
- Box model and geometry.
- Computed CSS and declaration provenance.
- Responsive viewport controls and breakpoint inspection.
- Screenshot capture and visual comparison.
- Overflow, clipping and layout diagnostics.
- Cascade inspection and token impact features (already implemented in 0.5.0; see `0.6-cascade-impact-plan.md`). Remaining work here is integrating them into the workspace, not building them.
- Light/dark and provider-aware preview improvements.
- Side-by-side component and instance comparison.
- Visual consistency and design-token deviation views over the existing token rules.
- Clearer visual presentation of existing cascade and style findings.
- Navigation between affected components and their source.

No similarity engine in this release; similarity detection belongs to 0.9.

**Workbench slices in this release:** the rest of CW-4: responsive and theme controls on the canvas, Vite/Next canvas parity tests (on the Next.js canvas from 0.7), and performance and bundle gates for the isolated canvas.

**Release gate:** Select an element and inspect accurate measured geometry; trace styles to source where evidence supports it; distinguish exact, inferred and unavailable source mappings; compare supported viewport outputs.

### 0.9.0 — Visual Codebase Intelligence

**Outcome:** Developers can discover and understand structural and visual patterns across their frontend codebase through one connected intelligence workspace.

This release surfaces, connects and deepens existing capabilities. It does not reimplement their rules. The Intelligence view and the new similarity analysis read the existing finding and evidence APIs.

| Capability             | Existing foundation                                              | 0.9 evolution                             |
| ---------------------- | ---------------------------------------------------------------- | ----------------------------------------- |
| Structural duplication | `component/extract-candidate`                                    | Similarity analysis and visual grouping   |
| Unused components      | Usage map and dead-code status                                   | Connected intelligence presentation       |
| Style redundancy       | `style/redundant-rules`, `token/duplicate`                       | Cross-component style patterns            |
| Token inconsistencies  | `token/hardcoded-match`, `token/near-match`, `token/overridden`  | Visual deviation analysis                 |
| Dependencies           | Usage graph, impact ("affects N places"), token dependency graph | Connected relationship exploration        |
| Component similarity   | —                                                                | New: structural, style and usage evidence |
| Visual clusters        | —                                                                | New                                       |
| Intelligence view      | —                                                                | New workspace route                       |

Scope:

- Component similarity detection using structural, style and usage evidence.
- Visual clustering of similar components and instances, and comparison workflows.
- The Intelligence view, bringing existing diagnostics and analysis together.
- Connected views for duplication, unused candidates, style redundancy, token inconsistencies and dependency relationships.
- Navigation from each finding to components, usages, rendered instances and source.

**Explainability:** findings extend the existing model rather than adding a new classification. Each intelligence finding exposes `EXTRACTED` or `INFERRED`, severity, confidence, supporting evidence, known limitations, and related components and usages. Two visually similar components may behave differently, so similarity is reported as an inference with its evidence, never as a confirmed duplicate.

**Testing and quality integrations (carried over):** Vitest, Storybook test, Playwright (as an optional separate package) and axe-core integrations, visual regression workflows, saved scenarios and route-level checks, test results linked to components and routes, and CLI enforcement: `snoop check` (non-zero exit on non-baselined diagnostics at the configured severity) and `snoop scan --update-baseline`. Do not build a new general-purpose test runner; Snoop orchestrates established tools.

**Release gate:**

- Similarity and cluster findings show their evidence, confidence and limitations, and are measured against a fixture with known similar and dissimilar components.
- The Intelligence view reuses the workspace APIs and finding model, and is lazy-loaded with its visualisations kept out of the initial workspace bundle.
- `pnpm bundle:size` on the production build stays within the existing 150 kB dashboard JavaScript budget. Lazy loading alone is not proof.
- Supported checks run from Snoop with actionable results, and Snoop says which checks were not run and why.

### 0.10.0 — Repository Workflow

**Outcome:** Developers can manage common Git and development workflows without leaving Snoop.

Scope:

- Git status and branch awareness.
- Fetch and pull.
- Push.
- Branch creation and switching.
- Commit history.
- Stage/unstage files and hunks.
- Working-tree, staged and commit diffs.
- Conflict detection and assisted resolution.
- Terminal output and dev-server lifecycle controls.
- Build and test command execution.

Safety requirements:

- Show the affected branch and changes before remote operations.
- Require explicit confirmation for push, pull when it may alter local work, branch deletion, reset and other consequential operations.
- Never silently discard changes or resolve conflicts.
- Use the installed Git executable rather than implementing Git internals.

**Release gate:** Complete common repository workflows with clear previews, confirmations and error reporting.

### 0.11.0 — Contextual Agent and Reviewed Editing

**Outcome:** The agent can understand a selected component and propose evidence-based changes.

Scope:

- Explain components, dependencies and styles.
- Explain runtime and diagnostic findings.
- Suggest responsive and visual improvements.
- Propose refactors and shared-component extraction.
- Generate component variants and tests.
- Produce source patch previews.
- Show diffs and affected usages.
- Require developer approval before applying changes.
- Run relevant tests and re-scan after changes.
- Support optional AI providers; no mandatory AI dependency.

**Release gate:** Agent actions are grounded in source/runtime evidence; every source modification is reviewable; no silent write-back or remote Git operation; the developer can reject or revert proposed changes.

### 1.0.0 — Stable Visual Developer Platform

**Outcome:** Snoop is dependable for daily development in its documented supported environments.

Scope:

- Stable CLI and local service.
- Stable workspace and runtime protocol.
- Stable manifest and schema policy.
- Documented React and supported Next.js compatibility.
- Component exploration, visual inspection and testing workflows.
- Safe source-editing and Git workflows included only if their release gates are met.
- Security, performance, packaging and upgrade hardening.
- Migration and troubleshooting documentation.
- Compatibility test matrix and release process.

**Release gate:** All advertised capabilities have documented support and tests; existing projects can install, upgrade and remove Snoop safely; core workflows work locally without mandatory cloud or AI services; no known critical data-loss or security issues.

### 1.1.0+ — Framework Expansion and Desktop

Scope, sequenced by validated demand:

- Vue adapter.
- Solid adapter.
- Svelte adapter.
- Angular and custom-elements support.
- Mixed-framework monorepo support.
- Browser extension for inspecting externally hosted pages where browser permissions permit.
- Optional Electron desktop shell.
- Advanced visual-to-source editing and design-tool integrations.

Do not claim universal framework support until each adapter has a documented capability matrix and conformance tests.

---

## 7. Technical stack and integration choices

**Proposed, not adopted** where this table conflicts with AGENTS.md (React + Vite + Tailwind workspace UI, Fastify, SQLite, Electron). The dashboard stays Preact + plain CSS; the server stays Connect + `ws`. Playwright must be a separate optional package.

These are proposed choices for the product direction. Audit existing dependencies and working implementations before replacing anything.

| Layer              | Proposed choice                           | Notes                                                                                        |
| ------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| Language           | TypeScript                                | Shared contracts and tooling                                                                 |
| Monorepo           | pnpm workspaces                           | Retain current workspace                                                                     |
| Snoop workspace    | React + Vite                              | Snoop's own UI, not a target-project requirement                                             |
| Styling            | Tailwind CSS                              | Keep design tokens and UI primitives consistent                                              |
| Local service      | Node.js + Fastify                         | Local API, scanning and session orchestration; compare with existing server before migration |
| JS/TS analysis     | TypeScript Compiler API + Babel as needed | Preserve existing Babel-based scanner where useful                                           |
| CSS analysis       | PostCSS                                   | Static CSS parsing and provenance                                                            |
| Runtime inspection | Browser client and DOM APIs               | Geometry, computed styles and observation                                                    |
| Component testing  | Storybook + Vitest                        | Optional integrations                                                                        |
| Browser testing    | Playwright                                | Optional integration                                                                         |
| Accessibility      | axe-core                                  | Run on demand or through testing workflows                                                   |
| Git                | Native Git CLI                            | Avoid reimplementing Git                                                                     |
| Local persistence  | SQLite when history/indexing requires it  | Keep current JSON manifest; don't add DB complexity prematurely                              |
| Desktop, later     | Electron                                  | Optional shell, not core architecture                                                        |

### Architecture boundaries

- Universal core contracts must not import framework adapters.
- Framework adapters understand framework-specific syntax and runtime behavior.
- Bundler integrations are separate from rendering-framework adapters.
- Runtime communication uses a versioned protocol.
- Dashboard consumes stable manifest/finding APIs, not scanner internals.
- Rules remain deterministic and independent of the dashboard.
- Agent consumes evidence and proposes changes; it does not define the analysis truth.
- Storybook, Vitest, Playwright and Git remain integrations around their own established tools.

### Package organization (direction, not an instruction to create every folder immediately)

The existing package layout should be audited and evolved incrementally. A possible future organization is:

```text
packages/
  core/
  runtime/
  cli/
  adapters/
    react/
    next/
    vue/
    solid/
    svelte/
  integrations/
    vite/
    storybook/
    vitest/
    playwright/
    git/
  workspace/
  protocol/
  storage/
  agent/
apps/
  dashboard/
```

Do not move or duplicate packages solely to match this diagram. First establish ownership, dependencies, published entry points and test boundaries in the current repository.

---

## 8. Universal project and framework support

React is the first reference implementation. Framework expansion must not destabilize the React product.

Project detection should identify:

- Frameworks/renderers.
- Bundlers and build tools.
- Languages and file types.
- Routers and framework ecosystems.
- Styling systems.
- Workspace/monorepo boundaries.
- Applications and shared packages.

Do not confuse a renderer with a build tool or router. For example, Next.js is a React-based framework integration; Vite is a build tool; TanStack Router is a routing ecosystem.

Every adapter should declare capabilities such as:

- Component discovery.
- Usage resolution.
- Dependency analysis.
- Template analysis.
- Runtime instrumentation.
- Source mapping.
- Style provenance.
- Component isolation.

Partial support is acceptable if Snoop reports it accurately.

---

## 9. Source editing and visual-to-source workflow

Visual editing should be source-aware, not just DOM mutation.

Desired workflow:

1. Select a rendered element.
2. Resolve its component and source mapping.
3. Identify whether a style comes from a prop, token, utility class, CSS module, global stylesheet or another source.
4. Preview the proposed change.
5. Show the exact source diff and affected usages.
6. Require approval.
7. Apply the patch.
8. Re-run relevant checks and report the result.

Do not silently add inline styles when a value belongs in a shared token or stylesheet. If provenance is uncertain, ask the developer or show the limitation rather than guessing.

---

## 10. Git and project-operation safety

Snoop may eventually manage repository and development operations, but must do so transparently.

- Read-only Git status and diff can be readily available.
- Stage, commit, branch changes and remote operations must show their scope.
- Push and other remote changes require explicit user approval.
- Pull must detect and explain possible conflicts or local-work impact.
- Destructive operations must never run silently.
- Mask environment secrets and never display their values by default.
- Do not execute arbitrary project commands without showing what will run and obtaining appropriate approval.
- Keep the local service bound to loopback by default and protect local sessions with appropriate origin/token checks.

---

## 11. Versioning policy

Distinguish four different version numbers:

1. **Product milestone:** e.g. Snoop 0.8.0.
2. **Package version:** e.g. @snoopui/core 0.8.0.
3. **Manifest schema version:** the serialized project-analysis format.
4. **Runtime protocol version:** browser-client/local-service communication.

They do not need to advance together.

Recommended release practices:

- Use Changesets for package changelogs and coordinated/independent package releases.
- Keep package APIs and peer dependencies documented.
- Version manifest and runtime protocol independently.
- Add migrations when schemas change.
- Keep release notes focused on user-visible outcomes.
- Avoid treating every feature branch as a product release.
- Use prerelease tags for experimental integrations where appropriate.

---

## 12. Development rules for working against this roadmap

1. Work on the current milestone, not the entire roadmap.
2. Each milestone must have a clear outcome and release gate.
3. Keep a separate backlog for future ideas.
4. Do not rewrite working scanner/runtime functionality without evidence and a migration plan.
5. Add tests for behavior before declaring a feature complete.
6. Document capability limits and unsupported cases.
7. Prefer small, reviewable changes.
8. Do not add packages or infrastructure before a real milestone needs them.
9. Keep core analysis useful without AI.
10. Do not start Electron before the local web workspace has proven its value.
11. Do not advertise framework support beyond what is tested.
12. Update this roadmap when a product decision changes; record why and which milestone is affected.
13. **Intelligence must be explainable:** every automated finding exposes its supporting evidence, confidence and limitations. Similarity, duplication and inconsistency findings are candidates for developer review, not definitive conclusions or automatic modifications.

### Definition of done for a milestone

A milestone is complete only when:

- Its stated user outcome works end-to-end.
- Existing supported workflows remain functional.
- Relevant automated tests pass.
- Error and unsupported states are handled clearly.
- Security and performance implications are reviewed.
- Documentation and release notes are updated.
- The release gate can be demonstrated in a real fixture or example project.

---

## 13. Relationship to other documents

This file is the only roadmap. Other documents keep their own role and link here for release order and scope:

- `AGENTS.md`: coding rules, locked decisions and safety constraints. It wins on safety and scope when it conflicts with this file.
- `handbook.md`: positioning, strategy and dependencies.
- `docs/0.6-cascade-impact-plan.md` and `docs/0.6-workspace-redesign-plan.md`: historical implementation plans, both shipped.
- The root `CHANGELOG.md`: what each release shipped.

New milestone detail goes into this file, not into a separate plan document. A large item (such as source write-back) may get a design document, but its release and scope stay here. When a decision changes, update this file and the AGENTS.md decision log in the same change.

---

## 14. Current focus

0.6.4 (section 6, [0.6.x patch releases](#06x-patch-releases)). Work on the current release only; later releases change only through an edit to this file.
