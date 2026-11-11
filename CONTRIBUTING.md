# Contributing

Snoop is a local-first developer tool. Read [AGENTS.md](AGENTS.md) before making
architectural changes, and use [handbook.md](handbook.md) as the product source
of truth.

## Setup

Requires Node 22.18 or newer and pnpm 11.

```bash
pnpm install
pnpm check
```

`pnpm check` is the local gate: formatting, linting, type checking, tests,
build, schema generation, package linting, type-export checks, docs links, and
license checks. CI runs the same checks.

## Current milestone

M0: foundations. Do not implement scanner, dashboard, runtime, style resolver,
or rules before their milestone. The milestone order and scope are in
[AGENTS.md](AGENTS.md).

## Workflow

1. Read [AGENTS.md](AGENTS.md) and the relevant docs.
2. Keep the change inside the current milestone.
3. Add tests next to the behavior.
4. Update docs in the same change.
5. Run `pnpm check` and the relevant package smoke test.

## Pull requests

- Keep one milestone slice per PR.
- Use `feat:`, `fix:`, `chore:`, `docs:`, `test:`, or `refactor:` commit
  prefixes.
- Explain any new dependency, including its license, maintenance status, and
  bundle cost.
- Do not commit `dist/`, `.snoop/`, coverage output, or local configuration.
- Do not weaken a CI gate; fix the cause or raise the issue.

## Documentation

Docs live in [docs/](docs/README.md) as plain Markdown so they can be consumed
by a site later. Relative links are checked in CI. Keep code samples inside
fenced blocks so the link checker ignores example URLs.

## Scope reminders

- No AI, analytics, telemetry, or outbound network calls.
- No write-back before v1.
- No Next.js, webpack, Rspack, or esbuild support before v1.
- No root `components.json`; the manifest lives at `.snoop/manifest.json`.
- No React fiber internals for source mapping.
