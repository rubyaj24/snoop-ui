# a11y/contrast

## Summary

Warns when the selected element's text contrast is below WCAG AA: 4.5:1 for
normal text, 3:1 for large text.

## Category

Accessibility

## Severity

`warning` (configurable)

## What it detects

```tsx
// Gray on white — ~2.8:1 (fails AA)
<div style={{ color: '#999', background: '#fff' }}>
  Low contrast text
</div>

// Medium gray on light gray — ~3.5:1 (fails AA)
<div style={{ color: '#777', background: '#f0f0f0' }}>
  Still too low
</div>

// White on accent blue — ~4.6:1 (passes AA)
<button style={{ color: '#fff', background: '#0066cc' }}>
  Good contrast
</button>
```

## Why it matters

Low contrast text is unreadable for users with:

- Color vision deficiencies
- Low vision
- Age-related vision changes
- Situational impairments (bright sunlight, low-quality screens)

WCAG AA requires **4.5:1** for normal text and **3:1** for large text. Snoop
treats text as large at a computed `font-size` of at least 24px, or at least
18.66px with `font-weight` 700 or more (18pt and 14pt bold).

## Fix

- Increase color contrast (darker text or lighter background)
- Use design tokens with guaranteed contrast ratios
- Test with contrast checkers during design

## Confidence

`INFERRED` — computed from the element's computed `color` and
`background-color`.

## When it runs

The rule runs on the element selected in the dashboard, which posts that
element's detail to the compute-only `POST /__snoop/measured` endpoint. It does
not run during a route sweep. Findings appear in Quality for the selection.

It skips, rather than guesses, when:

- the background is transparent or translucent, because the colour behind the
  element is not known;
- a colour cannot be parsed (for example `oklch()` or `color-mix()`).

Translucent text is blended over the opaque background before the ratio is
computed.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'a11y/contrast': 'warning',
  },
});
```
