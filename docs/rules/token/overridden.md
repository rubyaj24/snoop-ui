# token/overridden

## Summary

Warns when a scoped selector redefines a design token with a different value.

## Category

Token hygiene

## Severity

`warning` (configurable)

## What it detects

A token is a custom property defined at `:root`, `html`, `:host` or `body`, or
listed in the manifest's token table. The rule reports a non-root selector that
declares the same custom property with a different value:

```css
/* tokens.css */
:root {
  --color-accent: #713fff;
}

/* card.css */
.card {
  --color-accent: #ff3366; /* the card subtree no longer follows the token */
}
```

Deliberate theme overrides are not reported: selectors such as `.dark`,
`.light`, `.theme-*`, `[data-theme]`, `[data-mode]`, `[data-color-scheme]`,
`:root[...]`, `:root.*`, `html[...]`, `html.*`, and rules inside
`@media (prefers-color-scheme)`. Re-declaring a token with its own value is not
reported either.

A literal value that equals a token (`color: #713fff`) is
[`token/hardcoded-match`](../token-hardcoded-match.md), not this rule.

## Why it matters

A local redefinition silently forks the design system for one subtree. Changing
the token at the root no longer reaches it, and the override is easy to miss in
review because the usages still read `var(--color-accent)`.

## Fix

- Remove the override if it is accidental.
- Add a new token (for example `--color-card-accent`) and use it where the
  different value is intended.
- If it is a theme, scope it under a theme selector such as `[data-theme]`.

## Confidence

`INFERRED` — the redefinition is exact, but Snoop cannot tell whether a scoped
override is intentional.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'token/overridden': 'warning',
  },
});
```
