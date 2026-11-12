# token/undefined-var

**Purpose:** Flag `var(--custom-property)` references that point to undefined variables, with a did-you-mean suggestion.

## Why it matters

A typo in a CSS variable name (e.g., `var(--spcae-4)` instead of `var(--space-4)`)
falls back to the initial value or the fallback, silently breaking the design.
This rule catches those typos and suggests the closest defined token.

## Bad example

```css
.card {
  padding: var(--spcae-4); /* typo: should be --space-4 */
}
```

## Good example

```css
.card {
  padding: var(--space-4);
}
```

## When it fires

- A declaration value contains `var(--name)`.
- `--name` is not found in the manifest's token table.
- `--name` is not defined as a custom property in any scanned stylesheet.

The rule extracts all `--name` references from `var()` functions, including
those with fallbacks like `var(--name, fallback)`.

## When it deliberately does not fire

- The variable is defined in the token table or in a scanned stylesheet.
- The `var()` reference uses a valid variable name.

## Severity and confidence

- **Severity:** `error` (configurable)
- **Confidence:** `INFERRED` — the undefined status is certain, but the
  did-you-mean suggestion is a heuristic (Levenshtein distance ≤ 3).

## Automatic fix

If a close match is found (edit distance ≤ 3), the fix replaces the variable
name in the declaration with the suggested name.

## Configuration

```ts
rules: {
  'token/undefined-var': 'error', // 'error' | 'warning' | 'info' | 'off'
}
```
