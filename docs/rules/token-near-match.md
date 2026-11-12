# token/near-match

**Purpose:** Flag length values that are close to a design token (within tolerance).

## Why it matters

Values like `padding: 13px` when the token is `--space-3: 12px` are often
intentional uses of the token that drifted by a pixel or two. Surfacing these
helps catch near-misses that `hardcoded-match` would not catch.

## Bad example

```css
.card {
  padding: 13px; /* --space-3 is 12px */
}
```

## Good example

```css
.card {
  padding: var(--space-3);
}
```

## When it fires

- A declaration value is a length (px, rem, em, etc.).
- The numeric value differs from a token's numeric value by at most the
  configured tolerance (default `1px`).
- The units match (e.g., both `px`).
- The declaration does not already use `var(--token)`.

## When it deliberately does not fire

- The value already uses `var(--token)`.
- The value is not a length (colors, keywords, etc.).
- The difference exceeds the tolerance.
- The units don't match (e.g., `13px` vs `0.8125rem`).

## Severity and confidence

- **Severity:** `info` (configurable)
- **Confidence:** `INFERRED` — the match is based on numeric proximity, not
  source evidence.

## Automatic fix

The fix replaces the hardcoded value with `var(--token-name)`.

## Configuration

```ts
rules: {
  'token/near-match': 'info', // 'error' | 'warning' | 'info' | 'off'
}
tolerance: {
  px: 1, // adjust the pixel tolerance
}
```

The tolerance applies to all length units after conversion to the declaration's
unit.
