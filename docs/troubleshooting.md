# Troubleshooting

Every user-facing error should eventually link to an entry here.

## The dashboard shows “not rendered”

Snoop measures the app that is actually running. If a component is not on the
current route, it has no box to measure. Navigate to a route that renders it, or
use the pop-out mode and navigate there.

## The dashboard cannot find the source for an element

The element may come from a dependency, a dynamic class name, or code that the
tagging transform skipped. Snoop labels unknown provenance rather than guessing.
Check that the file is inside `include` and not matched by `exclude`.

## `/ui` conflicts with an app route

Set `basePath` in `snoop.config.ts` to a path your app does not use. See
[configuration](config.md).

## The iframe is blocked

Some apps set framing headers or a strict content security policy. Use the
dashboard's pop-out mode; the app opens in its own tab and the same local
WebSocket protocol drives measurement.

## The scan missed a component

The MVP detects components that return JSX, including default/named exports and
`memo`/`forwardRef` wrappers. Components created by less common higher-order
patterns may be marked `INFERRED` or missed. Check the manifest `errors` array
for per-file parse warnings.

## A warning looks wrong

Diagnostics carry a confidence label. `INFERRED` findings are suggestions.
You can mute a rule in `snoop.config.ts`, or add the finding to the baseline.
Please report false positives with the fixture that reproduces them.

## Related

- [Quickstart](quickstart.md)
- [Concepts](concepts.md)
- [Security and privacy](security.md)
