# Rules reference

Snoop's diagnostics engine runs a small set of deterministic rules against the
static manifest and the style index. Each rule is independent and can be
configured in `snoop.config.ts`:

```ts
rules: {
  'token/hardcoded-match': 'warning',
  'token/near-match': 'info',
  'token/undefined-var': 'error',
}
```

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

| Code                    | Purpose                                        | Severity | Confidence |
| ----------------------- | ---------------------------------------------- | -------- | ---------- |
| `token/hardcoded-match` | A hardcoded value exactly matches a token      | warning  | EXTRACTED  |
| `token/near-match`      | A length value is close to a token             | info     | INFERRED   |
| `token/undefined-var`   | A `var(--name)` references an unknown variable | error    | INFERRED   |

See each rule's page for details.
