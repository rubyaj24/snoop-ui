# CLI reference

The CLI has two commands: `init` and `scan`.

## `snoop init`

`init` looks at the project first and prints a setup plan. It writes nothing
until you confirm.

1. **Detect.** It reads `package.json`, the lockfile and the config files in
   the project directory and reports the framework, package manager, React,
   TypeScript, Tailwind and test runner, plus which Snoop pieces are already in
   place. Detected frameworks: Vite + React, Next.js App Router, Next.js Pages
   Router, TanStack Start, React Router framework mode, Remix, Create React App,
   and a monorepo root.
2. **Plan.** Each step is marked:
   - `[snoop]` – `init` does it: create `snoop.config.ts`, and in a Next.js App
     Router project add the dev-only agent `<script>` to `<body>` of the root
     layout.
   - `[you]` – a change to your own build config (`vite.config`,
     `next.config`, `instrumentation.ts`). Snoop never edits these; the plan
     shows the exact code to add.
   - `[done]` – already set up.
3. **Confirm.** In a terminal it asks `Apply N [snoop] steps? [y/N]`. With
   `--yes` it applies without asking. Without a terminal (CI, scripts) and
   without `--yes`, it prints the plan and changes nothing.

Supported today: Vite + React and the Next.js App Router. For the Pages Router,
TanStack Start, React Router framework mode, Remix and Create React App, `init`
explains why and makes no changes. At a monorepo root it asks you to run it in
the app package with `--cwd`.

The layout edit is idempotent: a layout that already references
`/__snoop/agent.js` is left alone. If the layout has no single `<body>`
element, `init` prints the line for you to add by hand.

```bash
pnpm snoop init               # show the plan, then ask
pnpm snoop init --dry-run     # show the plan only
pnpm snoop init --yes         # apply the [snoop] steps without asking
pnpm snoop init --cwd ./apps/web
pnpm snoop init --port 4200   # custom Snoop server port for Next.js
```

Options:

- `--yes` — apply the `[snoop]` steps without asking.
- `--dry-run` — print the plan and change nothing.
- `--force` — overwrite an existing `snoop.config.ts` (otherwise it is reported
  as done and left alone).
- `--cwd <path>` — project directory, default the current directory.
- `--port <number>` — Snoop server port for the Next.js agent script (default:
  4123, or from `snoop.config.ts`).

## `snoop scan`

Scans the project, discovers exported React components, and writes the manifest.

```bash
pnpm snoop scan
pnpm snoop scan --out .snoop/manifest.json
pnpm snoop scan --cwd ./packages/app
pnpm snoop scan --config ./config/snoop.config.ts
pnpm snoop scan --no-cache
```

Options:

- `--out <path>` — manifest output path, default `.snoop/manifest.json`.
- `--cwd <path>` — project directory, default the current directory.
- `--config <path>` — load a specific config file instead of searching the
  project root.
- `--no-cache` — disable the content-hash cache in
  `.snoop/cache/scanner.v6.json`.

Exit behavior:

- `scan` exits successfully when the manifest is written, even if it contains
  scan warnings. Per-file errors are reported in the manifest.
- `check` (v1) will exit non-zero when new diagnostics exceed the configured
  severity.
- `--update-baseline` writes the current findings to the baseline file
  (`.snoop/baseline.json` by default) as known issues. Without it, `scan` prints
  how many findings are new and how many the baseline hides. It refuses a
  baseline path outside `.snoop/`.
- `--report` is not implemented yet; the single-file report is a stretch goal.

## Environment

The CLI is local and does not make outbound network calls. See
[security and privacy](security.md).

## Related

- [Configuration](config.md)
- [Schema reference](schema.md)
- [Quickstart](quickstart.md)
