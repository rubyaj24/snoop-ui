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

The rule checks every JSX call site in the manifest's `usageSites` against the
component's props. A prop counts as required when its type is non-optional and
it has no default (`tone = 'neutral'` in the parameter list is a default).
JSX children count as the `children` prop. The finding points at the call site.

Not reported:

- A call that spreads props (`<Button {...rest} />`). Snoop cannot know what the
  spread contains.
- Props whose required-ness react-docgen cannot read, such as props typed
  through a complex generic.

Before 0.6.4 the rule did not check call sites: it matched CSS Module class
names against component names and reported every required prop of a matching
component.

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

`EXTRACTED` — the required props come from the component's type and the
passed props from the call site's attributes. A value cannot reach a required
prop any other way except a spread, and calls with a spread are skipped.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'prop/missing-required': 'warning',
  },
});
```
