# UI Reference

Reference for the Snoop dashboard UI (`/ui`). The dashboard is built with Preact and plain CSS. Since 0.6.0 (unreleased) it has five regions: a global header, an Explorer, a Workspace, an Inspector, and a bottom drawer.

## Layout Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Header: brand, host, connection, scan status, issues, Usage map, Diff, Open │
├──────────────┬───────────────────────────────────────┬──────────────────────┤
│ Explorer     │ Workspace                             │ Inspector            │
│              │ [Canvas | App] toolbar                │ Properties           │
│ modes        │ ┌───────────────────────────────────┐ │ Appearance           │
│ search       │ │ preview only                      │ │ Code                 │
│ tree         │ └───────────────────────────────────┘ │ Quality              │
│ filters      │                                       │                      │
├──────────────┴───────────────────────────────────────┴──────────────────────┤
│ Drawer (opens on demand): Diagnostics | Test results                         │
└─────────────────────────────────────────────────────────────────────────────┘
```

The only footer is a one-line isolation summary (see [Providers and isolation](#providers-and-isolation)). Connection, app-connected, scan status, and cached-file information lives in the header. The screenshots and GIFs under `docs/assets` were captured before this layout and may not match it exactly.

---

## Collapsible Panels

The Explorer, Inspector, and Drawer each have a collapse button, so the Workspace can take the full width. Open or closed state is saved in the browser under the `snoop.panels.v1` localStorage key. Unreadable or missing data falls back to the defaults: Explorer and Inspector open, Drawer closed.

---

## Header

| Element                          | Description                                                                                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Brand**                        | Snoop wordmark                                                                                                                                            |
| **Host name**                    | The project or host name as plain text. There is no project switcher                                                                                      |
| **Workbench / Usage map / Diff** | Links between the workbench and the `/ui/usage` and diff routes                                                                                           |
| **Capabilities**                 | Opens a popover listing the detected framework, React, Tailwind, and test runner, and which features are available or why not                             |
| **Offline, retrying**            | Shown only when live updates from the dev server stop. A healthy connection shows nothing; a preview that has not connected is explained in the workspace |
| **Scan status**                  | `Idle` / `Scanning` / `Up to date` / `Scan failed`, with the number of cached files                                                                       |
| **Known count**                  | `· N known` next to the issue count when a [baseline](rules/README.md#baseline) hides N findings. Absent when nothing is hidden                           |
| **Issue count**                  | Button that toggles the bottom drawer on the Diagnostics tab                                                                                              |
| **Open app**                     | Opens the running app in a new browser tab. This link appears once, in the header                                                                         |

---

## Explorer (Left)

The Explorer has a mode toggle, search, the tree, status filters, and a rescan button. It no longer holds a usage card, a second "Components" title, or the Foundations section; the parent list ("Rendered by ...") is in the Inspector subtitle. Design tokens now live in the Inspector under Appearance.

### Modes

- **Components** shows the component tree built from `renders` edges in the manifest.
- **Application** lists `discoveredRoutes` with the `routeResults` status of each. Selecting a route switches the Workspace to App mode and navigates the iframe to it. The list is empty until a route sweep has discovered routes.

### Search and filters

- **Search** filters by component name, file, or export name (`⌘ K` focuses it).
- **Status filters** `All`, `Issues`, and `Unused` are views over existing data (`diagnosticCounts` and `deadIds`). Any filter other than `All` shows a flat list.
- **Rescan** triggers a manual scan.

### Tree row

```
┌──────────────────────────────────────┐
│ ▸  </>  ComponentName           ● 3 │
└──────────────────────────────────────┘
  ▲    ▲       ▲                    ▲
  │    │       │                    └─ Status: issue count, a plain dot when
  │    │       │                       clear, or DEAD; hover for the full label
  │    │       └─ Component name (truncated; hover shows the full name)
  │    └─ Component glyph
  └─ Expand/collapse toggle
```

Scan warnings (parse errors, missing files) appear in a collapsible section.

---

## Usage Map (`/ui/usage`)

The **Usage map** link in the header opens `/ui/usage` (under the dashboard
base path). The page is read-only and built from the manifest, so it needs no
running agent. The inspector stays mounted underneath, so returning keeps the
preview state.

A segmented control switches between three views, each with a count:

- **Clusters** group components by how many components render them directly:
  Hubs (5 or more), Shared (2 to 4), Single use (1), and Not rendered (0).
  Counts are computed in the browser from `renders` edges. Each cluster
  collapses, and shows the first 20 rows with a **Show more** button.
- **Dead components** lists `manifest.deadComponents`.
- **Unused exports** lists `manifest.unusedExports`. Rows that map to a
  scanned component are clickable.

Dead components and unused exports carry an **Inferred** label and a plain
reason, for example "Exported but no import or render found from any entry
point", because they come from static analysis and dynamic use is not seen.

The search box filters by name or file. **Sort** orders rows by most used
(direct users, then indirect) or by name.

Each row is compact: name, file, and three counts (direct users, indirect users,
and call sites from `usageSites`). The arrow button (`aria-expanded`) expands the
row to list the components that render it, what it renders, its single-component
`imports` edges, and every call site as `file:line` with an **Open in editor**
link when the session has an editor template. Selecting a name returns to the
inspector with that component selected. While the first scan runs the page
shows a scanning message, and a project with no components shows an empty state.

---

## Workspace (Center)

The Workspace holds a compact toolbar and the preview. The preview area contains only the canvas notice, the iframe, and the measurement overlay. Diagnostics, the selection header, and the skeleton panel are elsewhere (drawer and Inspector).

On Vite the canvas is served by the plugin and mounts the component with no
providers. On Next.js it is the app's own dev-only `snoop-canvas` route (added
by `snoop init`), so the component renders inside your root layout, with its
providers and CSS; route files and server-only components are not mounted and
the canvas says why. So that a
component with required content does not render empty, the dashboard passes
placeholder values for `children` and for required props whose scanned type
has a plain JSON value: `children` gets the component name, strings and React
nodes get the prop name in words, numbers get `0`, booleans `false`, and a
string-literal union its first member. Optional props keep the component's own
defaults. The canvas notice lists the props that received placeholders and any
required props that need a real value (for example function callbacks).
Placeholders come from the scanned props table, never from React internals.

### Toolbar

| Control                           | Description                                                                                                                                                                                                                                                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Canvas / Storybook / App**      | Canvas renders the selected component in isolation. Storybook renders its existing stories (see below). App shows the running app in a same-origin iframe. Canvas is disabled, with a fallback to App, when the session reports `canvas: false` and no `canvasUrl` (Next.js before `snoop init` adds the canvas route) |
| **Inspect**                       | Toggle click-to-inspect (requires an app connection). In App mode a notice says that clicks select elements instead of reaching the app. It shows **Inspect (paused)** while a route sweep runs                                                                                                                        |
| **Isolate**                       | App mode only. Dims everything except the selected component. Switching to Canvas turns it off                                                                                                                                                                                                                         |
| **Back / Forward / Reload / URL** | App mode only. Navigate the iframe                                                                                                                                                                                                                                                                                     |

### Storybook tab

The **Storybook** tab sits between Canvas and App. It reads the manifest's
`storybook` field (see [Storybook](storybook.md)); Storybook does not need to
be installed or running.

- **Story bar:** one chip per story of the selected component (`Primary`,
  `Secondary`, `Ghost`). Picking a chip renders that story in the canvas: the
  component with `meta.args` merged under the story's literal args, inside the
  same `isolation.providers` wrappers as the Canvas tab. A chip with `⚠` needs
  Storybook to render; its tooltip gives the reason. **Source:
  Button.stories.tsx** opens the story in your editor when `editor` is set.
- **Stage:** `Story preview` with a `Storybook detected` badge (or `Story files
found` when there is no `.storybook/main.*`). A story with a custom
  `render`, `decorators`, `loaders` or `play` shows **needs Storybook to
  render** with the reason instead of the canvas. A component without stories
  shows **No stories for Card** and **Use Canvas**.
- **Slow canvas:** if the canvas has not reported ready after 10 seconds, a
  calm **Still loading the canvas…** status appears with **Switch to App** and
  **Retry**. It never switches views or replaces the frame by itself and
  clears when the canvas is ready. See
  [troubleshooting](troubleshooting.md#the-canvas-says-still-loading-the-canvas).
- **Inspector, Properties:** while the tab is open, the Props view shows
  **Current story** (`Button / Primary`, the story file, and whether the link
  is Extracted or Inferred), **Args** (each literal arg as JSON, plus the args
  left out because they are not literals) and **Story availability** (other
  components with their story count or `No stories`; click one to select it).
  The note reads "Existing stories are reused. Snoop reads .storybook/ and
  never edits it."
- **Footer:** `Storybook: 4 stories · 1 component`.
- **Storybook not found:** with no `.storybook/` and no story files, the stage
  shows **Set up Storybook…** with the installer command for pnpm, npm or yarn
  (`pnpm dlx storybook@latest init`), a **Copy** button and the files the
  installer usually creates or changes. Snoop never runs the command; you run
  it yourself.

**Box model** and **Skeleton** are toggles inside the Inspector, next to the
blocks they control: Box model in Appearance → Styles, Skeleton in Code.

The toolbar only drives this dashboard's own preview. The preview iframe is
named `snoop-preview:<id>`, the agent inside reads that name, and commands and
measurements carry the id. The same app open in another tab, or a second
dashboard, ignores this dashboard's Inspect, Isolate and selection, and its
measurements never reach this Inspector.

The old static "Desktop" and "100%" labels were removed. There is no zoom control. The viewport control is in the Inspector States view.

---

## Motion Demos

The Figma design includes motion demos of key interactions. They predate the 0.6.0 layout, so control positions differ.

### Select Card

![Select Card](/docs/assets/motion/select-card.gif)

### Inspect Gap

![Inspect Gap](/docs/assets/motion/inspect-gap.gif)

### Box Model Toggle

![Box Model Toggle](/docs/assets/motion/box-model-toggle.gif)

### Skeleton Toggle

![Skeleton Toggle](/docs/assets/motion/skeleton-toggle.gif)

---

## Inspector (Right)

The Inspector header shows the selected component name, its kinds, and usage once. With nothing selected, or when the component is not rendered, each section shows a short empty state that says so. A segmented control switches sub-views inside a section.

| Section        | Sub-views and content                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Properties** | Props (controls and variants for every declared prop, runtime values), States (pseudo-states and the viewport control) and Providers (wrappers and context) |
| **Appearance** | Styles (computed styles with provenance and the box model), Cascade, Impact, and Tokens (design token foundations with the color/typography filter)         |

### States tab

- **Reproducible states.** Lists prop values that put the component in a state: boolean flags such as `loading`, `isLoading`, `pending`, `busy`, `disabled`, `hasError`, `isEmpty`, `selected`, `active`, `checked` or `open`, a string `error` prop, non-default members of a `status` or `state` union, and an array prop set to `[]` (empty). **Extracted** means the prop type allows the value (boolean, string, literal union). **Inferred** means only the name or an array type suggests it. Hover, focus and active stay under Pseudo-states. States that props cannot set are listed under "Cannot be reproduced" with the reason (for example a `Promise` prop, an `Error` object, or loading and error that come from `useQuery`). With at least one state, the canvas sub-bar offers **Preview one** and **Compare states**. States are listed Loading, Error, Empty, Disabled first, then the rest. Compare shows up to four checked states in a 2 by 2 grid (Default is Preview one), one isolated canvas frame per tile, each labelled with its state and source. The selected tile carries a **Selected** badge, and each frame grows to its component's height so nothing scrolls inside a tile. A required prop that no placeholder can fill is noted on the tiles that lack it. Values are sent through the existing props message. They are previews only; source is unchanged.
- **Saved scenarios.** A scenario is a named set of prop overrides. The canvas sub-bar shows **Default**, a chip per saved scenario, and **+ Save current** (enabled once you have overridden a prop). Applying a scenario replaces the current overrides; Default clears them. The **Scenarios** tab (next to Props and States) lists them under **Saved scenarios** with a count and Apply, Rename and Delete. They are stored in `.snoop/scenarios/<component>.json` and nothing else is written. If that file cannot be read, the bar says why and offers **Move aside and start fresh**, which keeps the file as `<name>.invalid-<n>.json`. Two dashboard pages can save at the same time; the second save reloads and keeps both scenarios. If the other page saved a scenario with the same name and different values, yours is kept as `<name> (2)` instead of overwriting it, and the bar says so. Snoop refuses a scenarios file, `.snoop/scenarios` or `.snoop` that is a symbolic link, and a folder in the file's place, and touches nothing outside `.snoop/`. Applying a scenario skips values whose prop no longer exists and lists them (for example `1 value not applied: tone`). In Compare states, a scenario's overrides that do not conflict with a state's own props also apply in every tile. Relation to the rest: fixtures are config (`snoop.config.ts`), scenarios are saved overrides applied on top of fixtures and story args, and stories stay unchanged and read-only. See [Schema reference](schema.md#saved-scenarios).
- **Pseudo-states.** Ticking `:hover`, `:focus`, `:active`, `:focus-visible` or `:focus-within` forces that state on the selected element. The agent copies every stylesheet rule that uses the pseudo-class into one agent-owned `<style data-snoop-pseudo-style>`, with the pseudo-class replaced by `[data-snoop-pseudo~="…"]`, and sets the attribute on the element. Computed styles, the box model and matched rules then show the forced state. Cross-origin stylesheets cannot be read and are not forced. Selecting another element clears the forced states.
- **Detected Variants and Element Classes.** Read-only. Variants are classes starting with `variant-`, `state-`, `mode-` or `theme-`, or a size name such as `size-md`. This is a naming guess, and classes like `btn-primary` are not detected. To switch a variant, use the Variants card in the Props tab. Forced pseudo-states apply to the selected element only, so ancestor-dependent selectors such as `.card:has(.btn:hover)` do not react.
- **Responsive Preview.** Fit fills the pane; the presets and the custom width (200 to 3840 px) set the preview width. A preview wider than the pane scrolls. The width is kept when you switch between Canvas and App.

| **Code** | Source location, export kind, Open in editor, and the skeleton block |
| **Quality** | Per-component issues, with buttons that open the drawer on Diagnostics or Test results. **Copy for agent** copies the findings as a plain-text brief (code, severity, confidence, location, suggested fix, routes) to paste into a coding agent or an issue; nothing is sent anywhere |

Impact attributes a rule to components through CSS Modules and selectors that contain the component name. Tailwind v4 utility classes (such as `bg-brand`) are not attributed to the components that use them, so a token used only through utilities can show fewer affected components than it has. Tokens referenced from another token's definition count as used.

### Providers and isolation

Reads `GET /__snoop/isolation`, which combines the scanner's static analysis with `isolation` in `snoop.config.ts` (see [config](config.md)).

- **Status bar** (Canvas view, above the stage): `✓ Isolated` or `✓ Isolated with wrappers` with the wrapper chain, outermost first (`ThemeProvider → DataProvider`). A component that cannot mount shows `⚠ Cannot be isolated`. The stage carries a `Wrappers applied` badge when wrappers are in use.
- **Properties, Providers** ("Providers and context"): one card per applied wrapper with `Applied · n/m` (its position in the chain) and the evidence of the detected needs it covers (`useQuery() · TrendsPanel.tsx:12`). A wrapper the canvas could not load reads `Failed` with the error; the canvas still renders without it. A detected need that no wrapper covers shows `Not configured`. A `Router` card reads `Not needed` unless a router need was detected. `View configuration · snoop.config.ts` expands to the matching override, the wrappers and the fixtures.
- **Limitation card:** for an async server component, a route file or a `server-only` module, the card explains why it cannot mount in Canvas and offers **Use App view**, which switches to the App view.
- **Explorer marker:** a `⚠` on the row of each component that cannot be isolated.
- **Footer:** `Isolation: N supported · N with wrappers · N limited`.

Detected needs are labelled Extracted or Inferred. Only the canvas's own report (a `postMessage` from the canvas frame) decides whether a wrapper loaded.

### Usages

The Code section has a Source tab and a Usages tab. Usages shows two lists for the selected component:

- **Call sites:** every JSX place that renders it, from the manifest `usageSites` (see [schema](schema.md)). Each row shows the enclosing component, the file and line, and an Open in editor link when an editor template is configured. A component with no call sites says it may be rendered dynamically.
- **Rendered instances:** the elements currently on screen, ordered top to bottom then left to right. Prev and Next step through them with wrap-around, and each step highlights and scrolls to that exact instance. The dashboard sends the instance index as the optional `nth` field of the `select` message.

### Computed Style

Table of highlighted CSS properties with provenance:

| Property    | Value     | Source                                                                    |
| ----------- | --------- | ------------------------------------------------------------------------- |
| `padding`   | `32px`    | `inline` · `exact` · `Card.tsx:12:4` · `style="padding: 32px"`            |
| `color`     | `#111129` | `css` · `inferred` · `globals.css:45` · `.card { color: var(--ink-950) }` |
| `font-size` | `16px`    | `tailwind` · `exact` · `tailwind.config.js` · `text-base`                 |

**Source badges:** `inline` (amber), `css` (default), `module` (purple), `tailwind` (green), `unknown` (red).

**Confidence:** `exact` (green, extracted from source) and `inferred` (amber, best guess from the cascade).

### Props

The Props tab shows a **Controls** section with one card per declared prop (from react-docgen): its name, type, `Required` or `Optional`, the default as written in source, and where the current value comes from (`Override`, `Story`, `Fixture`, `Placeholder` or `Default`). Changing a control re-renders the isolated canvas in place, without a reload. Overrides are a preview: they stay in dashboard memory for the session, are never written to disk, and never change source. The line under the title counts them: `2 preview overrides · Source unchanged`. **Reset** on a card drops that override; **Reset overrides** drops all of them for the selected component.

| Prop type                                             | Control                                                                                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `string`                                              | Text field                                                                                                                       |
| `number`                                              | Number field; text that is not a number shows an error                                                                           |
| `boolean`                                             | On/Off switch                                                                                                                    |
| Literal union (`'sm' \| 'md'`, `1 \| 2`)              | Select, plus a Default entry that clears the override                                                                            |
| Object, array or a named type (`Post`, `string[]`)    | JSON editor. Invalid JSON or the wrong shape shows a plain error, and the canvas keeps the last valid value                      |
| Function (`(id: string) => void`, `onClick` handlers) | **Log calls**: the canvas passes a stub that records each call (`onOpen("p9")`) in a Calls card. No code from the dashboard runs |
| `ReactNode`, `children`                               | Text field (rendered as text)                                                                                                    |
| Refs, component types, DOM objects, `Date`, generics  | Read-only, with the reason                                                                                                       |

Props layer in this order, the later one winning: placeholders for required props and the component's own defaults, then `isolation` fixtures from `snoop.config.ts` (see [config](config.md)), then the args of the active Storybook story, then the overrides. With a story selected, a control you change therefore replaces only that prop; every other prop keeps the story's value. A fixture that comes from a module is named on the card and resolved inside the canvas.

**Variants** lists one row of chips per variant prop. A union of string literals in the props table (`variant`, `size`, `tone`…) is **Extracted**. A class prefix on the selected element (`variant-danger`) that names a string prop without a literal type is **Inferred**. The chip in use is highlighted and the source default is marked `(default)`. Clicking a chip sets that prop's override.

Overrides only reach the Canvas view; the App view renders the app's own props. Saved scenarios are prop overrides too, so they reach the Canvas view only.

### Geometry

Measured elements come from the runtime agent. A component with no measured elements shows "Not rendered on the current route".

---

## Drawer (Bottom)

The drawer opens from the header issue count or from the Quality section buttons. It has two tabs and no Console tab.

### Diagnostics

Severity counts (errors, warnings, info), the issue list, and the route sweep panel.

```
┌────────────────────────────────────────────────────────────┐
│ token/near-match                    error                  │
│ padding: 14px is close to --space-4 (16px).                │
│ card.module.css:16:3–16:17          HIGH CONFIDENCE        │
│ ┌────────────────────────────────────────────────────────┐ │
│ │ Suggested fix: var(--space-4)                          │ │
│ └────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────┘
```

**Fields:** rule code, severity (`error` / `warning` / `info`), message, file and range, confidence (`EXTRACTED` / `INFERRED`), an optional fix suggestion, and route chips. Measured findings list the routes they were seen on, for example `/` and `/pricing`, with `+N` when there are more.

### Test results

Per-component tests (Snoop diagnostics for the selected component) and the project's own Vitest/Jest tests filtered to that component, from `GET /__snoop/tests`.

### Route Sweep

The sweep panel sits at the top of the Diagnostics tab. Measured rules only see what is rendered, so one page never covers the whole app. Snoop widens coverage two ways:

- **Passive.** Every route you visit in the preview is measured once the agent
  goes quiet (`sweep.settleMs`). Re-measuring a route, for example after a hot
  update, replaces that route's earlier results.
- **Sweep routes.** The button visits routes one at a time in the same preview
  iframe, waits for measurements to settle, and records the result per route.
  **Abort** stops it and **Clear** drops the stored results. When the sweep ends
  or is aborted the preview returns to the page you started on.

Routes come from the current preview route, `sweep.routes` in
`snoop.config.ts`, and same-origin links found in each visited page, in that
order, up to `sweep.maxRoutes`. Hash and query are dropped, trailing slashes
are merged, and downloads, `mailto:`/`tel:`, `target="_blank"` links and
non-HTML files are skipped. The sweep only changes the iframe address. It never
clicks buttons or submits forms. A route that reports no measurements within 10
seconds is listed as skipped. A route behind a login will measure the login
page.

What is measured: the measured rules only (`layout/proximity`, `render/error`,
`console/error`, `image/failed`, `layout/zero-size`, `layout/overflow`), computed
on the server by a single compute-only endpoint. The same finding on several
routes appears once with all its routes. Results live in the dashboard session.
They are not written to disk, not added to the manifest, and not part of the
baseline. `a11y/contrast` and `a11y/axe` run on the selected element only, and
their findings appear in Quality for that selection.

---

## Keyboard Shortcuts

| Shortcut | Action                       |
| -------- | ---------------------------- |
| `⌘ K`    | Focus component search       |
| `↑/↓`    | Navigate tree (when focused) |
| `Enter`  | Select component             |
| `←/→`    | Expand/collapse tree node    |

---

## Responsive Breakpoints

| Width       | Layout                                                                |
| ----------- | --------------------------------------------------------------------- |
| `> 1200px`  | Explorer, Workspace, and Inspector side by side, drawer at the bottom |
| `<= 1200px` | Panes stack in a single column and the page scrolls                   |
| `<= 800px`  | The header wraps onto several lines                                   |

------------ | ------------------------------------------------------- |
| `> 1060px` | 4-column grid |
| `820–1060px` | Tree left (full height), Preview + Detail stacked right |
| `< 820px` | Single column: Tree → Preview → Detail → Issues |

---

## Theme

Supports light/dark via `prefers-color-scheme`. CSS custom properties in `tokens.css`:

```css
:root {
  --canvas: #ffffff;
  --surface: #ffffff;
  --action-primary: #713fff;
  --text-primary: #111129;
  /* ... */
}

@media (prefers-color-scheme: dark) {
  :root {
    --canvas: #0e0e11;
    --surface: #16161a;
    --action-primary: #8b8bf0;
    --text-primary: #f4f4f5;
    /* ... */
  }
}
```

---

## Accessibility

- Semantic HTML (`role="tree"`, `role="treeitem"`, `aria-selected`, `aria-expanded`)
- Focus visible outlines
- Color contrast ratios ≥ 4.5:1
- `prefers-reduced-motion` respected
- Screen reader labels on all interactive elements

Sweep note: when a sweep finishes or is aborted, the preview iframe reloads its
original route, so scroll position and in-page app state are reset. Results are
session-only, and the dashboard keeps at most the 100 most recent routes.
