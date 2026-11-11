# Schema reference

Snoop publishes JSON Schemas generated from the zod contracts. The committed
files live in `schemas/` and are shipped with the package.

| Artifact         | Version | File                          |
| ---------------- | ------- | ----------------------------- |
| Manifest         | 1       | `schemas/manifest.v1.json`    |
| Diagnostics file | 1       | `schemas/diagnostics.v1.json` |
| Config           | 1       | `schemas/config.v1.json`      |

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

## Versioning

Manifest and diagnostics files carry an explicit version. A breaking shape
change increments the version and is documented in the changelog. Additive
fields do not require a version bump.

## Related

- [Concepts](concepts.md)
- [Product and strategy handbook](../handbook.md)
