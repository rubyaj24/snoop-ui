# Rules reference

Snoop's diagnostics engine runs a small set of deterministic rules against the
static manifest and the style index. Each rule is independent and can be
configured in `snoop.config.ts`:

```ts
rules: {
  'token/hardcoded-match': 'warning',
  'token/near-match': 'info',
  'token/undefined-var': 'error',
  'layout/proximity': 'off',
  'style/redundant-rules': 'info',
}
```

`layout/proximity` only produces findings when the dashboard supplies measured
elements; a static `snoop scan` never fires it.

The measured rules (`layout/proximity`, `render/error`, `console/error`,
`image/failed`, `layout/zero-size`, `layout/overflow`) only fire for routes that
actually render in the preview. The dashboard records every route you visit, and
**Sweep routes** widens coverage by visiting more routes in one go. See the
[UI reference](../ui-reference.md#route-sweep). `a11y/contrast` and `a11y/axe`
stay selection-only and are not part of a sweep.

Known limitation: `render/error` only fires for an element tagged
`ErrorBoundary` or `snoop-error-boundary`. Real apps rarely produce that tag, so
expect this rule to stay quiet in most projects.

Set a rule to `'off'` to disable it. The available severities are `error`,
`warning`, `info`, and `off`.

## Confidence

Every diagnostic carries a confidence label:

- `EXTRACTED` — the fact was read directly from source or the browser CSSOM.
- `INFERRED` — the match is indirect (e.g., a numeric value near a token, or a
  source line that could not be mapped unambiguously).

The dashboard labels both. Rules should prefer fewer `INFERRED` findings over
more coverage.

## Baseline

A baseline stores fingerprints of known diagnostics so a first scan is not a
wall of warnings. The fingerprint intentionally excludes line numbers, so an
edit elsewhere in the file does not resurface an issue.

Configure the baseline path in `snoop.config.ts`:

```ts
baseline: '.snoop/baseline.json';
```

The path must be a `.json` file under `.snoop/`, the only directory Snoop writes
to. Any other path is rejected when the config loads.

Record the current findings as known:

```bash
snoop scan --update-baseline
```

The file lists the fingerprints, sorted and without a timestamp, so it only
changes when the set of known issues changes and can be committed:

```json
{ "version": 1, "fingerprints": ["token/undefined-var:src/a.css:..."] }
```

From then on, findings in the baseline are hidden in the dashboard and the API,
and `snoop scan` prints `N new finding(s); M known finding(s) hidden by the
baseline`. The header shows the hidden count (`· 22 known`), so nothing
disappears silently. A new finding, or one whose fingerprint changed, is shown.
When you fix known issues, run `snoop scan --update-baseline` again to drop
them from the file. An unreadable or invalid baseline file hides nothing and
logs a warning. To turn a rule off entirely, set it to `'off'` in `rules`.

### Measured rule fingerprints

Measured rules (`layout/proximity`, `render/error`, `console/error`,
`image/failed`, `layout/zero-size`, `layout/overflow`) fingerprint an element
as `file:Component:tag@dLine:col`. `Component` is the smallest component in the
manifest that contains the element and `dLine` is the line offset from the start
of that component, so the fingerprint does not depend on which other elements
were measured. It is the same on every route, scroll position and sibling set,
and edits above the component do not change it. Elements from one source
position (a list of items) share a fingerprint. Editing lines inside the
component, or an element outside any component (absolute line), can change it.
Earlier versions used `file:line:col` or `file:tag#n`, so existing baseline
entries for these rules no longer match: the findings reappear once, and you can
re-add them to the baseline.

## Rule list

| Code                          | Purpose                                             | Severity | Confidence           |
| ----------------------------- | --------------------------------------------------- | -------- | -------------------- |
| `token/hardcoded-match`       | A hardcoded value exactly matches a token           | warning  | EXTRACTED            |
| `token/near-match`            | A length value is close to a token                  | info     | INFERRED             |
| `token/undefined-var`         | A `var(--name)` references an unknown variable      | error    | INFERRED             |
| `layout/proximity`            | Two measured elements sit closer than the gap limit | info     | INFERRED             |
| `style/redundant-rules`       | Two CSS rules declare the same styles               | info     | EXTRACTED            |
| `token/duplicate`             | Same token defined in multiple files                | warning  | EXTRACTED            |
| `token/overridden`            | Scoped selector redefines a root token              | warning  | INFERRED             |
| `selector/leak`               | Global CSS selector may leak into components        | info     | INFERRED             |
| `prop/missing-required`       | Component rendered without required prop            | warning  | INFERRED             |
| `render/error`                | Error boundary caught a render error                | error    | EXTRACTED            |
| `console/error`               | `console.error` in component subtree                | error    | INFERRED             |
| `image/failed`                | `<img>` failed to load                              | warning  | EXTRACTED            |
| `layout/zero-size`            | Rendered element has 0×0 rect                       | warning  | EXTRACTED            |
| `layout/overflow`             | Unintended scrollable overflow                      | info     | INFERRED             |
| `a11y/contrast`               | Text contrast below WCAG AA (4.5:1)                 | warning  | INFERRED             |
| `a11y/axe`                    | axe-core accessibility violations                   | off      | INFERRED             |
| `component/extract-candidate` | Large, repeated, or hardcoded JSX worth extracting  | info     | EXTRACTED / INFERRED |

See individual rule pages for details.
