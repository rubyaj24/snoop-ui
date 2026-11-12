# token/hardcoded-match

**Purpose:** Flag hardcoded values that exactly match a design token.

## Why it matters

When a value like `padding: 16px` matches a token like `--space-4: 16px`, the
token should be used instead. This keeps styling consistent and makes future
theme changes propagate automatically.

## Bad example

```css
.card {
  padding: 16px; /* matches --space-4 */
}
```

## Good example

```css
.card {
  padding: var(--space-4);
}
```

## When it fires

- A declaration value (length, color, etc.) exactly equals a token value from
  the manifest's token table.
- The declaration does not already use `var(--token)`.

The rule only considers tokens from `snoop.config.ts` `tokens` files and
CSS custom properties found in scanned stylesheets.

## When it deliberately does not fire

- The value already uses `var(--token)`.
- The value is not a recognized length or color (e.g., `auto`, `none`).
- The token table is empty.

## Severity and confidence

- **Severity:** `warning` (configurable)
- **Confidence:** `EXTRACTED` — both the declaration and the token are read
  directly from source.

## Automatic fix

The fix replaces the hardcoded value with `var(--token-name)`.

## Configuration

```ts
rules: {
  'token/hardcoded-match': 'warning', // 'error' | 'warning' | 'info' | 'off'
}
```
