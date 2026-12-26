# @snoopui/adapter-next

## 0.6.0

### Minor Changes

- 54c8f0b: 0.6.0 workspace release. The manifest records JSX call sites as `usageSites`, the session reports project `capabilities` (framework, React, Tailwind, test runner), and `/ui` gains a Usages tab, a capabilities popover, and collapsible panels. The dashboard `select` message accepts an optional `nth` so stepping through rendered instances highlights the exact element.
- Next adapter: load `snoop.config.ts` (scan, rules, sweep, editor) instead of hardcoded defaults. An invalid config logs one warning and falls back to defaults. `loadConfig` accepts `defaults` and `skipFile` options.

### Patch Changes

- Updated dependencies [54c8f0b]
  - @snoopui/core@0.6.0
  - @snoopui/adapter-vite@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.5.0
  - @snoopui/adapter-vite@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.2
  - @snoopui/adapter-vite@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies
  - @snoopui/core@0.4.1
  - @snoopui/adapter-vite@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @snoopui/core@0.4.0
  - @snoopui/adapter-vite@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [1389edd]
  - @snoopui/core@0.3.0
  - @snoopui/adapter-vite@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [b83d17d]
- Updated dependencies [4fe52c2]
  - @snoopui/core@0.2.0
  - @snoopui/adapter-vite@0.2.0

## 0.1.2

### Patch Changes

- 8720cdc: Add the `snoop-ui/next` export for Next.js App Router. The adapter supports
  Next `^15.0.0 || ^16.0.0` on both webpack and Turbopack, starts the Snoop
  dashboard and WebSocket server from `instrumentation.ts` on
  `http://127.0.0.1:4123`, and serves the dashboard at `/ui`. The tagging loader
  runs only in development, and the production build contains no Snoop tags or
  agent URL. Next 14 is dropped.
