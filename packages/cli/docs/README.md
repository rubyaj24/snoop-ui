# @snoopui/cli

## Package Documentation

This package is part of the Snoop UI monorepo.

### Overview

`@snoopui/cli` provides the command-line interface for Snoop. It includes three primary commands: `snoop init`, `snoop scan`, and `snoop check`. These commands allow developers to scan a React project, build the component manifest, run style diagnostics, and enforce style health in CI.

### Usage

```bash
# Initialize a new Snoop config
pnpm snoop init

# Scan a project and produce a manifest
pnpm snoop scan

# Run style checks with diagnostics
pnpm snoop check
```

### CLI Commands

| Command       | Description                                                                                                                                                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snoop init`  | Creates a `snoop.config.ts` file in the project root. Idempotent: skips if config already exists. In Next.js App Router projects, may add a dev-only agent `<script>` tag to the root layout.  |
| `snoop scan`  | Scans the project source, builds the component manifest, and writes it to `.snoop/manifest.json`. Also generates the style index at `.snoop/styles`. Can output to a custom path with `--out`. |
| `snoop check` | Runs `snoop check` in CI to fail the build on style issues. Supports baseline: known issues are hidden, new issues are visible. Uses fingerprints for stable diagnostics across line shifts.   |

### Configuration

CLI options are derived from `snoop.config.ts`:

```bash
pnpm snoop scan --out /path/to/manifest.json
pnpm snoop check --baseline .snoop/baseline.json
```

### Development

```bash
# Install dependencies
pnpm install

# Build the CLI binary
pnpm build

# Run tests
pnpm test

# Lint
pnpm lint

# Format
pnpm format
```

### Build

Built with `tsup` as a CJS/ESM entry point, outputs to `dist/`. The CLI is the executable entry point `snoop` bin.

### Test

```bash
pnpm test     # Vitest test suite for CLI commands
pnpm typecheck  # TypeScript type checking
```

Tests verify: `snoop init` idempotency, scan output format, check exit codes, baseline behavior, and fingerprint stability.

### License

MIT. See `LICENSE` file for details.
