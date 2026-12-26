# snoop-ui

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0
  - @snoopui/cli@0.6.0
  - @snoopui/adapter-vite@0.6.0
  - @snoopui/adapter-next@0.6.0

## 0.5.0

### Minor Changes

- Release 0.5: Cascade, Impact, Diff dashboard UI (0.6 features)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.5.0
  - @snoopui/adapter-vite@0.5.0
  - @snoopui/adapter-next@0.5.0
  - @snoopui/cli@0.5.0

## 0.4.2

### Patch Changes

- Polish 0.6 dashboard UI (Cascade, Impact, Diff views)
  - CascadeView: full cascade with winning/losing sources, specificity, provenance
  - ImpactView: token→rules→components graph, search, circular/unused detection
  - DiffPage: visual diff with category filters, markdown view
  - Browser-compatible cascade computation in client bundle
- Updated dependencies
  - @snoopui/core@0.4.2
  - @snoopui/adapter-vite@0.4.2
  - @snoopui/adapter-next@0.4.2
  - @snoopui/cli@0.4.2

## 0.4.1

### Patch Changes

- Fix build errors in 0.6 dashboard UI (Cascade, Impact, Diff views)
  - Remove duplicate variable declarations in diff-page.tsx
  - Add missing isDiffPath export in usage.ts
  - Fix formatLocation import in cascade-view.tsx
  - Inline formatDiffMarkdown to avoid server-only import in client bundle
  - Add schema and scan/diff subpath exports to core package.json
- Updated dependencies
  - @snoopui/core@0.4.1
  - @snoopui/adapter-vite@0.4.1
  - @snoopui/adapter-next@0.4.1
  - @snoopui/cli@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0
  - @snoopui/adapter-vite@0.4.0
  - @snoopui/cli@0.4.0
  - @snoopui/adapter-next@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0
  - @snoopui/adapter-next@0.3.0
  - @snoopui/adapter-vite@0.3.0
  - @snoopui/cli@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [b83d17d]
- Updated dependencies [4fe52c2]
  - @snoopui/core@0.2.0
  - @snoopui/adapter-vite@0.2.0
  - @snoopui/adapter-next@0.2.0
  - @snoopui/cli@0.2.0

## 0.1.2

### Patch Changes

- 8720cdc: Add the `snoop-ui/next` export for Next.js App Router. The adapter supports
  Next `^15.0.0 || ^16.0.0` on both webpack and Turbopack, starts the Snoop
  dashboard and WebSocket server from `instrumentation.ts` on
  `http://127.0.0.1:4123`, and serves the dashboard at `/ui`. The tagging loader
  runs only in development, and the production build contains no Snoop tags or
  agent URL. Next 14 is dropped.
- Updated dependencies [8720cdc]
  - @snoopui/adapter-next@0.1.2

## 0.1.0

### Minor Changes

- "Add Next.js adapter (@snoopui/adapter-next) with Webpack loader tagging, /ui rewrites, and instrumentation hook"

### Patch Changes

- Updated dependencies
  - @snoopui/adapter-vite@0.1.0
  - @snoopui/core@0.1.0
  - @snoopui/cli@0.1.0
