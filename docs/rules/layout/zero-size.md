# layout/zero-size

## Summary

Warns when a rendered element has zero width or zero height.

## Category

Layout correctness

## Severity

`warning` (configurable)

## What it detects

```tsx
// Width is 0
<div style={{ width: 0, height: 20 }} />

// Height is 0
<div style={{ width: 100, height: 0 }} />

// Both zero
<div style={{ width: 0, height: 0 }} />
```

## Why it matters

Zero-size elements are typically bugs:

- Element exists in DOM but renders invisibly
- Often caused by missing content, CSS errors, or conditional rendering bugs
- Can break layout (flex/grid items with 0 size)
- Accessibility issues (invisible interactive elements)

## Fix

- Ensure the element has content or explicit dimensions
- Check conditional rendering logic
- Verify CSS (e.g., `display: none` vs `width: 0`)
- Use `min-width`/`min-height` for flexible elements

## Confidence

`EXTRACTED` — measured directly from browser `getBoundingClientRect()`.

## Baseline support

`snoop scan --update-baseline` records this rule's current findings as known,
so they are hidden and counted; see [Baseline](../README.md#baseline).

## Configuration

```ts
export default defineConfig({
  rules: {
    'layout/zero-size': 'warning',
  },
});
```
