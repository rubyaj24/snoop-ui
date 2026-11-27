# token/overridden

## Summary

Warns when a hardcoded CSS value exactly matches a design token but doesn't use the token.

## Category

Token hygiene

## Severity

`warning` (configurable)

## What it detects

```css
/* tokens.css */
:root {
  --color-accent: #713fff;
  --space-4: 16px;
}

/* component.css */
.button {
  color: #713fff; /* matches --color-accent */
  padding: 16px; /* matches --space-4 */
  margin: 24px; /* matches --space-6 */
}
```

## Why it matters

Hardcoding values that match tokens defeats the purpose of a design token system:

- Theme changes won't propagate to these values
- Dark/light mode switching breaks
- Token usage tracking becomes inaccurate
- Refactoring becomes error-prone

## Fix

Replace the hardcoded value with the token reference:

```css
.button {
  color: var(--color-accent);
  padding: var(--space-4);
  margin: var(--space-6);
}
```

## Confidence

`INFERRED` — the match is exact but we cannot guarantee the author intended to use the token.

## Baseline support

Add to `.snoop/baseline.json` to mute known overrides during migration.

```json
{
  "token/overridden": ["component.css:color:#713fff:--color-accent"]
}
```

## Configuration

```ts
export default defineConfig({
  rules: {
    'token/overridden': 'warning',
  },
});
```
