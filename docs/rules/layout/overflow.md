# layout/overflow

## Summary

Warns when an element has unintended scrollable overflow.

## Category

Layout correctness

## Severity

`info` (configurable)

## What it detects

```tsx
// Container smaller than content with overflow: auto
<div style={{ width: 200, height: 100, overflow: 'auto' }}>
  <div style={{ width: 400, height: 200 }} /> {/* Forces scrollbars */}
</div>
```

Elements with `overflow: auto` or `overflow: scroll` that actually scroll.

## Why it matters

Unintended scrollbars indicate:

- Content larger than container (layout bug)
- Missing `flex-wrap`, `text-wrap`, or responsive sizing
- Content clipping that hides information
- Poor UX on mobile/touch devices

## Fix

- Use `flex-wrap: wrap` for flex children
- Add `min-width: 0` to flex items
- Use `text-wrap: balance` or `overflow-wrap: anywhere`
- Make container responsive with `max-width: 100%`
- Use `overflow: hidden` only when intentional

## Confidence

`INFERRED` — computed from `overflow` style and scroll dimensions.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'layout/overflow': 'info',
  },
});
```
