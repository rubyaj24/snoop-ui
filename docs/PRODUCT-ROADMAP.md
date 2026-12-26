# Snoop Product Roadmap

> **Status:** Proposed product direction and release sequence  
> **Last updated:** 2026-12-26  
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

Snoop is a local-first, framework-aware developer platform for understanding, exploring, inspecting, testing and improving the UI of an existing or new application.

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
- **Evidence before AI:** deterministic analysis identifies issues. AI is optional and works from real project context.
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

Workspace-wide tools should include Select, Measure, Inspect, Responsive preview, Interact, Screenshot, Test, Ask agent and Source control.

The interface should prioritize the explorer, canvas and inspector. Avoid turning the workspace into a crowded admin dashboard.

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

| Domain                  | Responsibility                                                                 |
| ----------------------- | ------------------------------------------------------------------------------ |
| Project intelligence    | Detect frameworks, bundlers, languages, workspaces and project structure       |
| Static analysis         | Parse source, discover components, usages, dependencies and styles             |
| Runtime inspection      | Observe rendered DOM, geometry, computed styles and interactions               |
| Component laboratory    | Isolate components, edit props, create variants and scenarios                  |
| Visual inspection       | Measure layout, inspect styles, compare screenshots and view responsive output |
| Testing orchestration   | Integrate component, browser, visual and accessibility tests                   |
| Codebase intelligence   | Detect duplication, unused candidates, style drift and dependency issues       |
| Source editing          | Propose and apply reviewed source changes                                      |
| Agent                   | Explain, plan and propose context-aware changes using Snoop evidence           |
| Source control          | Git status, diff, staging, commits, branches, fetch, pull and push             |
| Development environment | Manage local dev processes, terminal output and build/test commands            |

---

## 6. Proposed release roadmap

This is the **new proposed product release sequence**. It intentionally changes the sequencing of the older 0.x feature roadmap so the workspace becomes useful before more analysis features are added.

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

**Release gate:** Select a supported component and open an isolated preview; change supported props/data and see the preview update; reuse existing Storybook stories when available; clearly report components that cannot be isolated automatically.

### 0.8.0 — Visual Inspection and Responsive Testing

**Outcome:** Developers can inspect actual rendered UI and understand where its visual properties come from.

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

**Release gate:** Select an element and inspect accurate measured geometry; trace styles to source where evidence supports it; distinguish exact, inferred and unavailable source mappings; compare supported viewport outputs.

### 0.9.0 — Testing and Quality

**Outcome:** Developers can run and understand meaningful frontend checks from Snoop.

Scope:

- Vitest integration for unit/component tests.
- Storybook test integration where configured.
- Playwright integration for browser and end-to-end tests.
- Accessibility checks using axe-core.
- Visual regression workflows.
- Saved test scenarios and route-level checks.
- Test results linked to components/routes where evidence permits.
- Test execution and failure output in the workspace.

**Release gate:** Run supported checks from Snoop; show actionable test results and relevant source/component context; make clear which checks were not run and why.

Do not build a new general-purpose test runner. Snoop orchestrates established tools and presents their results.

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

### 1.0.0 — Stable React Developer Platform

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

## 13. Relationship to existing repository plans

This document records the proposed **product direction and release sequencing**. It does not silently delete or replace existing implementation plans.

Existing documents to preserve and reconcile:

- handbook.md — current strategy, stack and product constraints.
- AGENTS.md — current coding-agent instructions and locked implementation decisions.
- docs/0.6-cascade-impact-plan.md — detailed technical plan for cascade, token impact and snapshot diff.

The proposed roadmap changes the order and scope of product milestones. In particular, the new 0.6 milestone prioritizes the workspace foundation, while the older 0.6 cascade/impact work is already implemented and shipped in 0.5.0; it is not pending scheduling.

**Before implementation begins on a milestone that conflicts with the current handbook or AGENTS instructions, reconcile those documents deliberately.** Do not leave contradictory instructions for contributors or coding agents.

---

## 14. Immediate next actions

> CW-1 and CW-3 already shipped. Treat the items below as work on top of the existing three-pane `/ui`, not a rebuild.

For the next development cycle, focus only on the 0.6.0 Workspace Foundation:

- [x] Audit current /ui implementation and identify what should be retained.
- [x] Inventory current scanner, manifest, runtime and dashboard APIs.
- [x] Record existing UI problems and missing interactions.
- [x] Define the new three-panel workspace information architecture.
- [x] Define stable component definition, usage and rendered-instance navigation.
- [x] Build the workspace shell and responsive panel behavior.
- [x] Connect the existing component tree and source navigation.
- [x] Connect existing runtime selection/measurement where supported.
- [x] Add fixture-based end-to-end coverage for the main workflow.
- [x] Reconcile handbook.md and AGENTS.md before treating this roadmap as the active implementation contract.
- [ ] Publish a 0.6.0 release only after the release gate is met.

**The immediate goal is not to make Snoop do everything. It is to make the first complete Snoop workspace genuinely useful.**
