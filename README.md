# Snoop

**Swagger UI for your React components.** Install it, open `/ui`, and see what
you shipped and what is wrong with it.

Snoop is a local, no-AI inspector for React apps. It scans a project, lists every
component with its real geometry and style sources, flags style problems with
deterministic rules, and serves the result from a Vite dev plugin.

> **Status: pre-release, M2 dev plugin and `/ui` shell.** The package is not
> installable yet. The scanner discovers exported components and writes a
> deterministic manifest, `snoop init` / `snoop scan` work from the repository,
> and the Vite plugin serves the read-only dashboard at `/ui` with a live
> manifest API and WebSocket bridge. Runtime measurement and click-to-source
> begin in M3.

## What the MVP will do

- Scan a React project and build a deterministic component manifest.
- Serve `/ui` with a component tree, geometry, and style provenance.
- Measure real boxes and matched CSS in the running app.
- Flag token matches, near matches, and undefined CSS variables with severity
  and confidence.
- Keep known issues quiet with a baseline.
- Stay local: no telemetry, no network calls, no AI.

## Documentation

- [Documentation index](docs/README.md)
- [Quickstart](docs/quickstart.md)
- [Concepts](docs/concepts.md)
- [Product and strategy handbook](handbook.md)
- [Engineering instructions for agents](AGENTS.md)

## Development

```bash
pnpm install
pnpm check
```

Individual commands:

```bash
pnpm build
pnpm test
pnpm typecheck
pnpm lint
pnpm docs:links
pnpm pack:smoke
```

The package remains private with an unresolved license until the publishing
decision is recorded. See [CONTRIBUTING.md](CONTRIBUTING.md).
