# a11y/contrast

## Summary

Warns when text color contrast ratio is below WCAG AA threshold (4.5:1 for normal text).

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

WCAG AA requires **4.5:1** for normal text, **3:1** for large text (≥18pt or ≥14pt bold).

## Fix

- Increase color contrast (darker text or lighter background)
- Use design tokens with guaranteed contrast ratios
- Test with contrast checkers during design

## Confidence

`INFERRED` — computed from computed `color` and `background-color` styles.

## Baseline support

```json
{
  "a11y/contrast": [
    "src/Card.tsx:10:gray-on-white:2.8",
    "src/Badge.tsx:5:medium-gray-on-light-gray:3.5"
  ]
}
```

## Configuration

```ts
export default defineConfig({
  rules: {
    'a11y/contrast': 'warning',
  },
});
```
