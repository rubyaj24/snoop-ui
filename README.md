<div align=center>
<img width="763" height="237" alt="snoop_banner" src="https://github.com/user-attachments/assets/d15a6912-95fe-44d7-98e9-079a25636374" />
</div>
<br>

**Swagger UI for your React components.** Install it, open `/ui`, and see what
you shipped and what is wrong with it.

Snoop is a local, no-AI inspector for React apps. It scans a project, lists every
component with its real geometry and style sources, flags style problems with
deterministic rules, and serves the result from a Vite dev plugin.

> **Status: pre-release, M4 style provenance.** The package is not
> installable yet. The scanner discovers exported components and writes a
> deterministic manifest, `snoop init` / `snoop scan` work from the repository,
> and the Vite plugin serves the read-only dashboard at `/ui` with a live
> manifest API and WebSocket bridge. The runtime agent measures the running app,
> draws the overlay, and maps a click back to the component that rendered it.
> The detail panel now labels each computed style with its source file, line,
> selector, and exact-or-inferred confidence for inline, global CSS, CSS
> Modules, and Tailwind.

## What the MVP will do

- Scan a React project and build a deterministic component manifest.
- Serve `/ui` with a component tree, geometry, and style provenance.
- Measure real boxes and matched CSS in the running app.
- Jump from a click in the app to the component that rendered the element.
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
