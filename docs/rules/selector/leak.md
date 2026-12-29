# selector/leak

## Summary

Warns when a global CSS selector may unintentionally leak into component scope.

## Category

CSS architecture

## Severity

`info` (configurable)

## What it detects

```css
/* Global stylesheet */
button {
  font-family: inherit;
}

.card {
  border: 1px solid #ddd;
}

img {
  max-width: 100%;
}
```

These selectors apply globally and may unintentionally style components that don't expect them.

## Why it matters

Global selectors create implicit coupling between unrelated components:

- A component's appearance changes when global styles are added/removed
- CSS Modules / scoped CSS becomes unreliable
- Theme isolation breaks
- Hard to reason about component styling in isolation

## Fix

Scope selectors to a specific context:

```css
/* Good: scoped to a layout */
.app-layout button { ... }

/* Good: CSS Modules */
.button { ... } /* in Button.module.css */

/* Good: explicit class */
.my-component .button { ... }
```

## Confidence

`INFERRED` — global selectors are detected statically, but we cannot know if the leak is intentional.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'selector/leak': 'info', // or 'warning', 'error', 'off'
  },
});
```
