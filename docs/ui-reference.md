# UI Reference

Complete reference for the Snoop dashboard UI (`/ui`). The dashboard is a four-panel layout built with Preact and plain CSS.

## Layout Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Top Bar                                                                      │
│ [Snoop UI] [Scan status] [Live indicator] [App connected] [Inspect] [Refresh]│
├──────────────┬───────────────────────────┬─────────────────┬────────────────┤
│              │                           │                 │                │
│  Explorer    │       Preview             │    Detail       │    Issues      │
│  (286px)     │       (1fr)               │    (348px)      │    (348px)     │
│              │                           │                 │                │
├──────────────┴───────────────────────────┴─────────────────┴────────────────┤
```

---

## Top Bar

| Element            | Description                                                     |
| ------------------ | --------------------------------------------------------------- |
| **Brand**          | Snoop logo + "React component inspector" tagline                |
| **Scan status**    | Pill showing `Idle` / `Scanning` / `Up to date` / `Scan failed` |
| **Stats**          | Component count, edge count, files parsed, cached files         |
| **Live indicator** | WebSocket connection status: `Live` / `Connecting` / `Offline`  |
| **App connected**  | Runtime agent status: `App connected` / `No app`                |
| **Inspect button** | Toggle click-to-inspect mode (requires app connection)          |
| **Refresh button** | Trigger manual rescan                                           |

### Status Pills

```css
.status-pill.is-ready {
  background: var(--green-soft);
  color: var(--green);
}
.status-pill.is-scanning {
  background: var(--amber-soft);
  color: var(--amber);
}
.status-pill.is-error {
  background: var(--red-soft);
  color: var(--red);
}
```

---

## Explorer Panel (Left)

### Component Tree

Hierarchical tree built from `renders` edges in the manifest.

**Features:**

- **Search** — Filter by component name, file, or export name (`⌘ K` shortcut)
- **Expand/collapse** — Chevron toggles for parent components
- **Selection** — Click to select component for Detail panel
- **Issue badges** — Green dot (no issues) / Red dot (has issues) with count

### Tree Row Structure

```
┌─────────────────────────────────────────────────────────────┐
│ ▸  </>  ComponentName                    component.tsx  🔴 3 │
└─────────────────────────────────────────────────────────────┘
  ▲    ▲       ▲                          ▲               ▲
  │    │       │                          │               └─ Issue badge
  │    │       │                          └─ File name (mono)
  │    │       └─ Component name
  │    └─ Component glyph
  └─ Expand/collapse toggle
```

### Sections

| Section             | Content                                              |
| ------------------- | ---------------------------------------------------- |
| **Components**      | Hierarchical tree of all components                  |
| **Foundations**     | Design token conflicts (spacing, colors, typography) |
| **Component Usage** | Usage count + "View usage map" link                  |

### Warnings

Collapsible section showing scan warnings (parse errors, missing files, etc.).

---

## Preview Panel (Center)

### Toolbar

| Control      | Description                            |
| ------------ | -------------------------------------- |
| **App URL**  | Current preview URL (click to copy)    |
| **Reload**   | Reload iframe (`previewKey` increment) |
| **Open tab** | Open app in new browser tab            |

### Iframe Preview

The running application embedded in a same-origin iframe. Features:

- **Box model overlay** — Toggle to show margins/padding/borders
- **Skeleton view** — Toggle to show structure-only wireframes
- **Viewport selector** — Desktop / Mobile presets
- **Zoom** — 50% / 100% / 200%
- **Issue markers** — Red badges on elements with diagnostics

### Preview Note

> "The preview is the running app. Select a component to inspect the facts from the last static scan."

---

## Motion Demos

The Figma design includes motion demos demonstrating key interactions:

### Select Card

Demonstrates clicking a card to select it and view its measurements.

![Select Card](/docs/assets/motion/select-card.gif)

### Inspect Gap

Demonstrates clicking a gap to inspect spacing and see near-match diagnostics.

![Inspect Gap](/docs/assets/motion/inspect-gap.gif)

### Box Model Toggle

Demonstrates toggling the Box Model overlay to see margins, borders, and padding.

![Box Model Toggle](/docs/assets/motion/box-model-toggle.gif)

### Skeleton Toggle

Demonstrates toggling Skeleton view to see structure-only wireframes.

![Skeleton Toggle](/docs/assets/motion/skeleton-toggle.gif)

---

## Detail Panel (Right)

### Header

| Element             | Description                         |
| ------------------- | ----------------------------------- |
| **Component glyph** | `</>` icon in accent color          |
| **Component name**  | Large heading                       |
| **File location**   | `file:line:col` (monospace)         |
| **Badge**           | Runtime tag (e.g., `div`, `button`) |
| **Open source**     | Editor link (if configured)         |

### Metadata Grid

| Field       | Example                 |
| ----------- | ----------------------- |
| **Export**  | `default` / `named`     |
| **Node ID** | `cmp:src/Card.tsx#Card` |

### Geometry

Measured elements from the runtime agent:

| Element    | Tag   | Dimensions | Position |
| ---------- | ----- | ---------- | -------- |
| `div.card` | `div` | 480 × 260  | 172, 176 |

> Shows "Not rendered on the current route" when component has no measured elements.

### Computed Style

Table of highlighted CSS properties with provenance:

| Property    | Value     | Source                                                                    |
| ----------- | --------- | ------------------------------------------------------------------------- |
| `padding`   | `32px`    | `inline` · `exact` · `Card.tsx:12:4` · `style="padding: 32px"`            |
| `color`     | `#111129` | `css` · `inferred` · `globals.css:45` · `.card { color: var(--ink-950) }` |
| `font-size` | `16px`    | `tailwind` · `exact` · `tailwind.config.js` · `text-base`                 |

**Source badges:**

- `inline` (amber) — Inline `style` prop
- `css` (default) — Global stylesheet
- `module` (purple) — CSS Module
- `tailwind` (green) — Tailwind utility
- `unknown` (red) — Could not resolve

**Confidence:**

- `exact` (green) — Extracted from source
- `inferred` (amber) — Best guess from cascade

### Props

Documented props from react-docgen:

| Name      | Type                       | Required | Default     |
| --------- | -------------------------- | -------- | ----------- |
| `title`   | `string`                   | Yes      | —           |
| `variant` | `'primary' \| 'secondary'` | No       | `'primary'` |

### Relationships

| Section         | Description                                     |
| --------------- | ----------------------------------------------- |
| **Renders**     | Components this component renders (children)    |
| **Rendered by** | Components that render this component (parents) |

---

## Issues Panel (Far Right)

### Summary

Severity badges with counts:

- 🔴 `X errors`
- 🟠 `Y warnings`
- 🔵 `Z info`

### Issue List

Each issue shows:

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

**Fields:**

- **Code** — Rule identifier (e.g., `token/hardcoded-match`)
- **Severity** — `error` / `warning` / `info`
- **Message** — Human-readable description
- **File + range** — Source location
- **Confidence** — `EXTRACTED` / `INFERRED`
- **Fix** — Optional text edit suggestion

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

| Width        | Layout                                                  |
| ------------ | ------------------------------------------------------- |
| `> 1060px`   | 4-column grid                                           |
| `820–1060px` | Tree left (full height), Preview + Detail stacked right |
| `< 820px`    | Single column: Tree → Preview → Detail → Issues         |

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
