# @snoopui/cli

[![npm version](https://img.shields.io/npm/v/@snoopui/cli)](https://www.npmjs.com/package/@snoopui/cli)
[![npm downloads per week](https://img.shields.io/npm/dw/@snoopui/cli)](https://www.npmjs.com/package/@snoopui/cli)
[![npm downloads per month](https://img.shields.io/npm/dm/@snoopui/cli)](https://www.npmjs.com/package/@snoopui/cli)
[![total npm downloads](https://img.shields.io/npm/dt/@snoopui/cli)](https://www.npmjs.com/package/@snoopui/cli)
[![Socket supply-chain security](https://badge.socket.dev/npm/package/@snoopui/cli)](https://socket.dev/npm/package/@snoopui/cli)

The `snoop` command-line tool. Users normally get it by installing
[`snoop-ui`](../../snoop-ui/docs/README.md), whose `snoop` bin runs this
package. It is built on [`@snoopui/core`](../../core/docs/README.md) and
[`cac`](https://github.com/cacjs/cac).

## Commands

The CLI has two commands: `init` and `scan`. There is no `check` or `diff`
command; snapshot diffing is available in the dashboard and as
`diffManifests` in `@snoopui/core`.

| Command      | What it does                                                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snoop init` | Detects the framework, prints a setup plan, and after you confirm creates `snoop.config.ts` and (Next.js App Router) adds the dev-only agent `<script>` to the root layout. |
| `snoop scan` | Scans the project and writes the manifest to `.snoop/manifest.json`.                                                                                                        |

Run `snoop --help` or `snoop <command> --help` for the option list.

### `snoop init`

```bash
npx snoop init               # detect, print the plan, ask before writing
npx snoop init --dry-run     # print the plan only
npx snoop init --yes         # apply without asking (also needed outside a terminal)
npx snoop init --cwd ./apps/web
npx snoop init --force       # overwrite an existing snoop.config.ts
npx snoop init --port 4200   # Snoop server port written into the Next.js agent script
```

- `init` only writes `snoop.config.ts` and, in a Next.js App Router project, the
  dev-only agent tag in the root layout. Changes to `vite.config`,
  `next.config` or `instrumentation.ts` are printed as code for you to add.
- Without a terminal and without `--yes`, it prints the plan and changes
  nothing.
- For frameworks Snoop does not support yet (Next.js Pages Router, TanStack
  Start, React Router framework mode, Remix, Create React App) it explains why
  and makes no changes.
- See the [CLI reference](../../../docs/cli.md#snoop-init) for the full
  behaviour.

### `snoop scan`

```bash
npx snoop scan
npx snoop scan --out build/snoop-manifest.json
npx snoop scan --config ./snoop.config.ts
npx snoop scan --no-cache
```

| Option            | Default                | Meaning                             |
| ----------------- | ---------------------- | ----------------------------------- |
| `--out <path>`    | `.snoop/manifest.json` | Where to write the manifest         |
| `--cwd <path>`    | current directory      | Project directory                   |
| `--config <path>` | auto-detected          | Config file to load                 |
| `--no-cache`      | cache on               | Disable the content-hash scan cache |

The scan prints the component and file counts, how many files came from the
cache, and how many files had warnings. A file that cannot be parsed is reported
as a warning in the manifest and never fails the scan. Severities and `off`
switches from the config's `rules` key are honored.

Snoop writes only under `.snoop/` unless `--out` points elsewhere.

## Programmatic use

The package also exports its command implementations from `./src/cli/init.js`
and `./src/cli/scan.js`, for example `runScan` and `initConfig`. They are
internal helpers used by the CLI and its tests, so their shape may change.

## Development

```bash
pnpm --filter @snoopui/cli build       # tsup, outputs dist/cli.js
pnpm --filter @snoopui/cli test
pnpm --filter @snoopui/cli typecheck
```

Tests cover `init` idempotency and the Next.js layout edit, and the scan output
and options.

## License

MIT. See [LICENSE](../LICENSE).
