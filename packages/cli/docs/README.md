# @snoopui/cli

The `snoop` command-line tool. Users normally get it by installing
[`snoop-ui`](../../snoop-ui/docs/README.md), whose `snoop` bin runs this
package. It is built on [`@snoopui/core`](../../core/docs/README.md) and
[`cac`](https://github.com/cacjs/cac).

## Commands

The CLI has two commands: `init` and `scan`. There is no `check` or `diff`
command; snapshot diffing is available in the dashboard and as
`diffManifests` in `@snoopui/core`.

| Command      | What it does                                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `snoop init` | Creates `snoop.config.ts` if none exists. In a Next.js App Router project it also adds the dev-only agent `<script>` tag to the root layout. |
| `snoop scan` | Scans the project and writes the manifest to `.snoop/manifest.json`.                                                                         |

Run `snoop --help` or `snoop <command> --help` for the option list.

### `snoop init`

```bash
npx snoop init
npx snoop init --cwd ./packages/app
npx snoop init --force          # overwrite an existing snoop.config.ts
npx snoop init --port 4200      # Snoop server port written into the agent script
```

- Without `--force`, an existing `snoop.config.ts` is left alone and the command
  exits with an error.
- The Next.js layout edit is idempotent. If the layout cannot be parsed safely,
  `init` prints the line to add by hand instead of editing the file.
- Projects that are not Next.js App Router are not otherwise modified. The Vite
  config is never touched; add the plugin yourself (see the
  [quickstart](../../../docs/quickstart.md)).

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
