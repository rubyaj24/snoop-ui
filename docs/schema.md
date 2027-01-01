# Schema reference

Snoop publishes JSON Schemas generated from the zod contracts. The committed
files live in `schemas/` and are shipped with the package.

| Artifact         | Version | File                            |
| ---------------- | ------- | ------------------------------- |
| Manifest         | 1       | `schemas/manifest.v1.json`      |
| Diagnostics file | 1       | `schemas/diagnostics.v1.json`   |
| Config           | 1       | `schemas/config.v1.json`        |
| Style index      | 1       | `schemas/styles.v1.json`        |
| Write journal    | 1       | `schemas/write-journal.v1.json` |
| Saved scenarios  | 1       | `schemas/scenarios.v1.json`     |

## Manifest

The default output is `.snoop/manifest.json`.

```json
{
  "version": 1,
  "tokens": { "--space-3": "12px" },
  "nodes": [
    {
      "id": "cmp:src/Card.tsx#Card",
      "kind": "component",
      "name": "Card",
      "file": "src/Card.tsx",
      "exportName": "Card",
      "props": [{ "name": "title", "type": "string", "required": true }]
    }
  ],
  "edges": [
    {
      "from": "cmp:src/Page.tsx#Page",
      "to": "cmp:src/Card.tsx#Card",
      "relation": "renders",
      "confidence": "EXTRACTED"
    }
  ],
  "errors": []
}
```

Three more fields describe usage (all default to empty in older manifests):

- `usageMap`: component id to the sorted ids of every component that renders it,
  directly or transitively. Self renders are ignored, and components with no
  renderers have no entry.
- `deadComponents`: `{ id, name, file, exportName? }` for exported components
  that nothing renders or references. Entry points are exempt.
- `unusedExports`: `{ file, exportName, reason }` where `reason` is `unused`,
  `re-export`, or `barrel-file`.

A fourth field, `usageSites`, lists every JSX call site of a component (also
empty by default):

- `usageSites`: `{ target, from, file, line, col, props, spread }`. `target` is
  the id of the rendered component, `from` is the id of the smallest enclosing
  component (or `null` at module level), and `file`, `line`, and `col` locate
  the opening tag. `props` lists the attribute names passed (sorted, plus
  `children` when the call has JSX children) and `spread` is `true` when the
  call spreads props. Both default to empty and `false`, so older manifests
  still parse.
  The Usages tab in `/ui` reads this list. Sites are sorted for stable output.

An optional `storybook` field holds static Storybook discovery. It is omitted
when the project has no `.storybook/main.*` and no story files, so other
manifests are unchanged:

- `configFile`, `configStatus` (`read`, `unparseable` or `none`) and `globs`
  (the config's `stories` globs, project-relative).
- `files`: one entry per story file, sorted by path: `{ file, format, title?,
componentName?, componentId?, confidence?, argTypes, stories }`. `format` is
  `csf3` or `csf2`. `componentId` links to a node; `confidence` is `EXTRACTED`
  for a resolved `meta.component` import and `INFERRED` for a file-name match.
- `stories`: in source order, `{ id, exportName, name, loc, args,
skippedArgs, limitations }`. `args` are the literal args with `meta.args`
  merged under the story's own. `skippedArgs` names args that are not
  literals. `limitations` lists `{ kind, reason }` (`render`, `decorators`,
  `loaders`, `play` or `unsupported`); an empty list means the canvas can
  render the story without Storybook.

See [Storybook](storybook.md).

Manifest output is deterministic: arrays are sorted, paths use POSIX separators,
IDs are stable, and no timestamps are included. Per-file failures are recorded
instead of aborting the scan:

```json
{
  "code": "parse/syntax",
  "file": "src/Broken.tsx",
  "message": "Unterminated JSX contents. (2:14)"
}
```

Codes: `parse/syntax` and `parse/components` (a file that could not be
analysed), `scan/read` (a file that could not be read), and `tsconfig/extends`
(a tsconfig `extends` that points at no file, so its path aliases are ignored;
see [troubleshooting](troubleshooting.md#imports-through-a-path-alias-show-as-unused)),
`storybook/config` (a `.storybook/main.*` whose `stories` list is not static,
so the default story patterns were used), and `storybook/parse` and
`storybook/read` (a story file that could not be parsed or read).

## Session

`GET /__snoop/session` describes the running dev server for the dashboard. Beside
`basePath`, `appUrl`, `token`, `canvas`, `sweep`, and `editor`, it can carry a
`capabilities` object:

```json
{
  "framework": "vite",
  "react": "19.2.0",
  "tailwind": "4.1.0",
  "testRunner": "vitest"
}
```

- `framework`: `vite`, `next`, or `unknown`.
- `react` and `tailwind`: installed versions, omitted when the package is absent.
- `testRunner`: `vitest`, `jest`, or `null` when none is installed. The Tests tab
  needs a runner.

The Capabilities popover in the `/ui` header renders this object. The field is
optional, so older servers and clients keep working.

## Style index

The style index is a separate payload served by the plugin at
`/__snoop/styles`. It is deliberately not merged into the manifest: the browser
CSSOM remains the source of truth for values, and the index only supplies
file/line provenance, tokens, and inline-style locations.

```json
{
  "version": 1,
  "tokens": { "--color-accent": "#2f6feb" },
  "rules": [
    {
      "file": "src/Card.module.css",
      "selector": ".card",
      "runtimeSelector": "._card_1uyz9_1",
      "declarations": [
        { "property": "padding", "value": "1.5rem", "important": false, "line": 4, "col": 3 }
      ],
      "atRules": [],
      "module": true,
      "line": 1,
      "col": 1
    }
  ],
  "inlineStyles": [
    {
      "src": "src/Button.tsx:10:5",
      "file": "src/Button.tsx",
      "range": { "start": { "line": 10, "col": 5 }, "end": { "line": 10, "col": 40 } },
      "confidence": "EXTRACTED"
    }
  ],
  "tailwind": false,
  "errors": []
}
```

`runtimeSelector` is present when the browser matches a different selector than
the source text, which is the CSS Modules case. `inlineStyles` carries the
source range of the JSX `style` attribute so the resolver can point at the
attribute, not just the element. The index is deterministic and uses the same
POSIX-relative paths as the manifest.

## Diagnostics

Diagnostics are a separate artifact because they depend on measurements and
rules. Each diagnostic has a source range, severity, confidence, message,
optional fix, and a baseline fingerprint.

```json
{
  "code": "token/near-match",
  "severity": "warning",
  "confidence": "INFERRED",
  "file": "src/Card.module.css",
  "range": { "start": { "line": 14, "col": 3 }, "end": { "line": 14, "col": 17 } },
  "message": "padding: 13px is close to --space-3 (12px).",
  "fix": { "kind": "replace", "text": "var(--space-3)" },
  "fingerprint": "token/near-match:src/Card.module.css:padding:13px"
}
```

Fingerprints exclude line numbers so a known issue survives edits elsewhere in
the file.

`GET /__snoop/diagnostics` returns the diagnostics with the
[baseline](rules/README.md#baseline) applied: known findings are left out, and
`baselinedCount` (present only when it is above zero) says how many. The scan
snapshot on the WebSocket and `GET /__snoop/status` carry the same
`baselinedCount`. The baseline file itself is `{ "version": 1, "fingerprints":
[...] }`, with fingerprints sorted and unique.

## Saved scenarios

Scenarios are named sets of prop overrides saved from the workbench canvas. One
file per component lives at `.snoop/scenarios/<safe-id>.json`. It has no
timestamps, sorted keys, and at most 30 scenarios and 256 KB. Mock data stays
local in `.snoop/`.

```json
{
  "version": 1,
  "componentId": "cmp:src/PostCard.tsx#PostCard",
  "scenarios": [{ "name": "Long text", "overrides": { "title": "A very long title" } }]
}
```

Scenarios are saved overrides. They apply on top of fixtures (`snoop.config.ts`)
and story args, and replace the current overrides when applied. Stories stay
read-only. `GET`, `PUT` and `DELETE /__snoop/scenarios?component=<id>` read, save
and remove them. The endpoint needs the session token, refuses cross-origin
requests, and only writes under `.snoop/scenarios/`.

`GET` and a successful `PUT` return `{ "scenarios": [...], "revision": "<id>" }`
and the same value in an `ETag` header. The revision is `missing` when no file
exists. A `PUT` must send the revision it last loaded in an `If-Match` header, so
two dashboard pages cannot overwrite each other:

| Status | Meaning                                                                                    |
| ------ | ------------------------------------------------------------------------------------------ |
| 428    | `If-Match` is missing.                                                                     |
| 412    | The file changed since that revision. Reload with `GET` and send the change again.         |
| 409    | The file exists but cannot be read. The body has `unreadable: { reason, file, revision }`. |
| 413    | The scenarios exceed 30 entries or 256 KB.                                                 |

A `GET` on a file that cannot be read returns 200 with an `unreadable` object
(`reason`, `file`, `message`) and an empty list. Nothing is overwritten. To start
over, send a `PUT` with `"moveAside": true` and the unreadable revision. Snoop
renames the file to `<file>.invalid-<n>.json`, never overwriting an earlier one,
and then saves. The dashboard offers this as **Move aside and start fresh**.
`DELETE` follows the same rules: it needs `If-Match` (428 without it, 412 when
stale) and returns 409 for a file that cannot be read, so a newer-format file is
never deleted by accident. Add `&moveAside=true` to rename that file aside
instead. Snoop also refuses to write when `.snoop` or `.snoop/scenarios` is a
symbolic link (409). Two dev servers on one project root do not coordinate
writes; the revision check catches most overlaps but run one at a time.
Saving an empty list removes the file. Saves from one dashboard page are queued, and
a 412 reloads the list and replays the change by scenario name.

## Versioning

Manifest, diagnostics, and style-index files carry an explicit version. A
breaking shape change increments the version and is documented in the
changelog. Additive fields do not require a version bump.

## Related

- [Concepts](concepts.md)
