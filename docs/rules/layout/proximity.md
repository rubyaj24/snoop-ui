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

- Two measured elements have an edge gap ≤ tolerance on one axis and overlap on
  the other, and their rectangles do not contain one another
- Diagonally adjacent rectangles with small gaps on both axes are reported as
  `corner` proximity
- The default gap is 10px (configurable via `layoutProximity.px` in `snoop.config.ts`)
- Elements are compared using their measured rectangles from the runtime agent

Proximity types detected:

- **corner**: Both horizontal and vertical gaps are within tolerance
- **horizontal**: Only the horizontal gap is within tolerance
- **vertical**: Only the vertical gap is within tolerance

## When it deliberately does not fire

- The rectangles are separated by more than the configured tolerance on both axes
- One measured rectangle contains the other (nested elements are expected)
- Fewer than 2 measured elements exist in the app
- A static scan has no measured elements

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
  "fingerprint": "layout/proximity:src/App.tsx:4:2:src/Button.tsx:9:2:horizontal"
}
```
