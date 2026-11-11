# CLI reference

The MVP CLI exposes `init` and `scan`. `check` is v1 work.

## `snoop init`

Creates a `snoop.config.ts` file when one does not already exist. It does not
modify the Vite config; the quickstart shows the manual plugin step.

```bash
pnpm snoop init
```

Planned flags:

- `--force` — overwrite an existing config.

## `snoop scan`

Scans the project and writes the manifest.

```bash
pnpm snoop scan
pnpm snoop scan --out .snoop/manifest.json
pnpm snoop scan --cwd ./packages/app
```

Planned flags:

- `--out <path>` — manifest output path, default `.snoop/manifest.json`.
- `--cwd <path>` — project directory, default the current directory.
- `--update-baseline` — write the current diagnostic fingerprints to the
  baseline.
- `--report` — M6 stretch: write a single-file HTML report.

Exit behavior:

- `scan` exits successfully when the manifest is written, even if it contains
  scan warnings. Per-file errors are reported in the manifest.
- `check` (v1) will exit non-zero when new diagnostics exceed the configured
  severity.

## Environment

The CLI is local and does not make outbound network calls. See
[security and privacy](security.md).

## Related

- [Configuration](config.md)
- [Schema reference](schema.md)
- [Quickstart](quickstart.md)
