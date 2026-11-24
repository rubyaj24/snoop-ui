# layout/proximity

**Purpose:** Flag elements that are closer than the configured pixel tolerance.

## Why it matters

When UI elements are too close to each other, it can create visual clutter and
accessibility issues. This rule helps maintain proper spacing between elements
in the rendered app.

## Bad example

```jsx
// Two buttons rendered too close together
<div style={{ marginLeft: '2px' }}><Button>Save</Button></div>
<div><Button>Cancel</Button></div>
```

## Good example

```jsx
// Buttons with proper spacing
<div style={{ marginLeft: '16px' }}><Button>Save</Button></div>
<div><Button>Cancel</Button></div>
```

## When it fires

- Two measured elements have horizontal distance ≤ tolerance OR vertical distance ≤ tolerance
- The default tolerance is 10px (configurable via `layoutProximity.px` in `snoop.config.ts`)
- Elements are compared using their measured rectangles from the runtime agent

Proximity types detected:

- **corner**: Both horizontal and vertical distance within tolerance
- **horizontal**: Only horizontal distance within tolerance
- **vertical**: Only vertical distance within tolerance

## When it deliberately does not fire

- Elements are separated by more than the configured tolerance
- The layout tolerance is set to 0 or a very large value
- Fewer than 2 measured elements exist in the app
- Elements are from different components that are not rendered simultaneously

## Severity and confidence

- **Severity:** `info` (configurable via `snoop.config.ts` `rules` setting)
- **Confidence:** `INFERRED` — based on measured pixel distances from the browser

## Automatic fix

No automatic fix is provided — spacing changes require intentional design
decisions. Consider using CSS spacing utilities or design system spacing scales.

## Configuration

```ts
// snoop.config.ts
export default defineConfig({
  layoutProximity: {
    px: 10, // default tolerance in pixels
  },
  rules: {
    'layout/proximity': 'info', // 'error' | 'warning' | 'info' | 'off'
  },
});
```

## Diagnostic example

```json
{
  "code": "layout/proximity",
  "severity": "info",
  "confidence": "INFERRED",
  "file": "src/App.tsx",
  "message": "Elements Button and Button are horizontal proximity (8px / 0px). Consider adding spacing.",
  "fingerprint": "layout/proximity:src/App.tsx:src/Button.tsx:8:0"
}
```
