# token/duplicate

## Summary

Warns when the same CSS custom property (design token) is defined in multiple places.

## Category

Token hygiene

## Severity

`warning` (configurable)

## What it detects

```css
/* file1.css */
:root {
  --color-accent: #713fff;
}

/* file2.css */
:root {
  --color-accent: #6b2fff; /* duplicate! */
}
```

## Why it matters

Duplicate token definitions create confusion about which value is authoritative. When a token is redefined, the later definition wins in CSS cascade order, but the intent is unclear. This can lead to:

- Inconsistent theming across the app
- Hard-to-debug visual regressions
- Token system becoming unreliable as a single source of truth

## Fix

Consolidate the token definition to a single location (typically a central `tokens.css` or theme file). Remove duplicate definitions.

## Confidence

`EXTRACTED` — the token name and file locations are precisely known from the static CSS index.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
// snoop.config.ts
export default defineConfig({
  rules: {
    'token/duplicate': 'warning', // or 'error', 'info', 'off'
  },
});
```
