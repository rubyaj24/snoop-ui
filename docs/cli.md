# CLI reference

The MVP CLI exposes `init` and `scan`. `check` is v1 work.

## `snoop init`

Creates a `snoop.config.ts` file when one does not already exist. It does not
modify the Vite config; the quickstart shows the manual plugin step.

```bash
pnpm snoop init
pnpm snoop init --cwd ./packages/app
pnpm snoop init --force
```

Options:

- `--force` — overwrite an existing `snoop.config.ts`.
- `--cwd <path>` — project directory, default the current directory.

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
