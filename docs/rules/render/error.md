# render/error

## Summary

Reports when a React error boundary catches a render error in a component subtree.

## Category

Runtime correctness

## Severity

`error` (configurable)

## What it detects

```tsx
class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <div data-snoop-error-boundary="true">Something went wrong</div>;
    }
    return this.props.children;
  }
}

// Somewhere in the tree:
<ErrorBoundary>
  <BrokenComponent /> {/* throws during render */}
</ErrorBoundary>;
```

The element with `data-snoop-error-boundary="true"` is reported.

## Why it matters

Render errors crash the entire component subtree. Error boundaries prevent whole-app crashes but indicate:

- Bugs in component logic
- Invalid prop data
- Missing error handling for async operations
- Third-party component failures

## Fix

- Fix the underlying component bug
- Add proper error handling
- Validate props with PropTypes or TypeScript
- Use try/catch in event handlers (not render)

## Confidence

`EXTRACTED` — detected by the `data-snoop-error-boundary` attribute added by the error boundary.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'render/error': 'error',
  },
});
```

## Note

The error boundary must render its fallback on an element with
`data-snoop-error-boundary="true"`, as in the example above. React gives no DOM
signal for a caught render error, and Snoop does not read React internals, so a
boundary without the attribute is not detected. The name of the boundary
component does not matter. Before 0.6.4 the rule never reported, even with the
attribute.

The rule runs on measured elements: the element must be rendered when the
dashboard measures or a route sweep visits the page.
