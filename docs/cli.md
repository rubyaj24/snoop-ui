# CLI reference

The MVP CLI exposes `init` and `scan`. `check` is v1 work.

## `snoop init`

Creates a `snoop.config.ts` file when one does not already exist. It does not
modify the Vite config; the quickstart shows the manual plugin step.

In a Next.js App Router project (a `next` dependency and `app/layout.tsx|jsx` or
`src/app/layout.tsx|jsx`), `init` also adds this line as the first child of
`<body>`:

```tsx
{
  process.env.NODE_ENV === 'development' && (
    <script type="module" src="http://127.0.0.1:4123/__snoop/agent.js" />
  );
}
```

The edit is idempotent: a layout that already references `/__snoop/agent.js` is
left alone. If the layout has no single `<body>` element, `init` prints the line
for you to add by hand. Non-Next projects are not touched.

```bash
pnpm snoop init
pnpm snoop init --cwd ./packages/app
pnpm snoop init --force
pnpm snoop init --port 4200   # custom Snoop server port
```

Options:

- `--force` — overwrite an existing `snoop.config.ts`.
- `--cwd <path>` — project directory, default the current directory.
- `--port <number>` — Snoop server port for the agent script (default: 4123, or from `snoop.config.ts`).

Without `--force`, an existing config is left untouched and the command exits
with an error.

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
  `.snoop/cache/scanner.v2.json`.

Exit behavior:

- `scan` exits successfully when the manifest is written, even if it contains
  scan warnings. Per-file errors are reported in the manifest.
- `check` (v1) will exit non-zero when new diagnostics exceed the configured
  severity.
- `--update-baseline` and `--report` are not implemented yet. The baseline is M5
  work; the single-file report is an M6 stretch goal.

## Environment

The CLI is local and does not make outbound network calls. See
[security and privacy](security.md).

## Related

- [Configuration](config.md)
- [Schema reference](schema.md)
- [Quickstart](quickstart.md)
