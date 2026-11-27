# prop/missing-required

## Summary

Warns when a component with required props is rendered without providing those props.

## Category

Component correctness

## Severity

`warning` (configurable)

## What it detects

```tsx
interface ButtonProps {
  /** Required: the click handler */
  onClick: () => void;
  /** Optional: button label */
  label?: string;
}

// Usage without required prop
<Button label="Click me" />; // Missing onClick!
```

## Why it matters

Missing required props cause runtime errors or undefined behavior. The component contract is violated, leading to:

- Crashes in production
- Silent failures (e.g., button does nothing)
- Hard-to-debug issues when props are passed through multiple layers

## Fix

Provide all required props:

```tsx
<Button onClick={handleClick} label="Click me" />
```

Or make the prop optional with a default:

```tsx
interface ButtonProps {
  onClick: () => void;
  label?: string;
}

// In component:
const handleClick = props.onClick ?? (() => {});
```

## Confidence

`INFERRED` — we know the prop is required from static analysis, but cannot guarantee the runtime value wasn't provided through context or other means.

## Baseline support

```json
{
  "prop/missing-required": ["Button:onClick:src/App.tsx:10"]
}
```

## Configuration

```ts
export default defineConfig({
  rules: {
    'prop/missing-required': 'warning',
  },
});
```
