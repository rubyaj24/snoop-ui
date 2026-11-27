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

The baseline is an array of fingerprints. `snoop scan --update-baseline` (v1)
will add new fingerprints to the file.

## Rule list

| Code                    | Purpose                                             | Severity | Confidence |
| ----------------------- | --------------------------------------------------- | -------- | ---------- |
| `token/hardcoded-match` | A hardcoded value exactly matches a token           | warning  | EXTRACTED  |
| `token/near-match`      | A length value is close to a token                  | info     | INFERRED   |
| `token/undefined-var`   | A `var(--name)` references an unknown variable      | error    | INFERRED   |
| `layout/proximity`      | Two measured elements sit closer than the gap limit | info     | INFERRED   |
| `style/redundant-rules` | Two CSS rules declare the same styles               | info     | EXTRACTED  |
| `token/duplicate`       | Same token defined in multiple files                | warning  | EXTRACTED  |
| `token/overridden`      | Local value shadows a design token                  | warning  | INFERRED   |
| `selector/leak`         | Global CSS selector may leak into components        | info     | INFERRED   |
| `prop/missing-required` | Component rendered without required prop            | warning  | INFERRED   |
| `render/error`          | Error boundary caught a render error                | error    | EXTRACTED  |
| `console/error`         | `console.error` in component subtree                | error    | INFERRED   |
| `image/failed`          | `<img>` failed to load                              | warning  | EXTRACTED  |
| `layout/zero-size`      | Rendered element has 0×0 rect                       | warning  | EXTRACTED  |
| `layout/overflow`       | Unintended scrollable overflow                      | info     | INFERRED   |
| `a11y/contrast`         | Text contrast below WCAG AA (4.5:1)                 | warning  | INFERRED   |
| `a11y/axe`              | axe-core accessibility violations                   | off      | INFERRED   |

See individual rule pages for details.
