---
'@snoopui/cli': patch
'snoop-ui': patch
---

`snoop init` now detects the project before changing anything and prints a setup plan: framework (Vite + React, Next.js App Router or Pages Router, TanStack Start, React Router framework mode, Remix, Create React App, monorepo root), package manager, React, TypeScript, Tailwind, test runner, and which Snoop pieces are already wired. Steps marked `[snoop]` (create `snoop.config.ts`, add the Next.js layout agent tag) are applied only after you confirm, or with `--yes`; steps marked `[you]` (Vite plugin, `next.config`, `instrumentation.ts`) are shown as code to add. `--dry-run` prints the plan only. Without a terminal and without `--yes`, `init` now changes nothing, so scripts that relied on the old behaviour need `--yes`. An existing `snoop.config.ts` is reported as done instead of failing the command. Unsupported frameworks get a plain explanation and no changes; at a monorepo root, `init` lists the app packages to run it in.
