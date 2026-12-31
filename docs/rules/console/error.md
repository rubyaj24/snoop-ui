# console/error

## Summary

Reports when `console.error` is called within a component's subtree.

## Category

Runtime correctness

## Severity

`error` (configurable)

## What it detects

```tsx
function MyComponent() {
  useEffect(() => {
    console.error('API request failed:', error);
  }, []);

  return <div>Component</div>;
}
```

The agent intercepts `console.error` and attaches the message to the nearest ancestor with `data-snoop-src`.

## Why it matters

`console.error` in production indicates:

- Unhandled promise rejections
- Failed API requests
- Third-party library errors
- Deprecated API usage
- Bugs that don't throw but log errors

These often represent real bugs that don't crash but degrade functionality.

## Fix

- Handle the error case properly (try/catch, `.catch()`)
- Convert to proper error boundary or error state
- Remove debug `console.error` calls
- Use structured error reporting (Sentry, etc.)

## Confidence

`INFERRED` — the error is attributed to the nearest snoop-tagged ancestor, which may not be the exact source.

## Baseline support

`snoop scan --update-baseline` records this rule's current findings as known,
so they are hidden and counted; see [Baseline](../README.md#baseline).

## Configuration

```ts
export default defineConfig({
  rules: {
    'console/error': 'error',
  },
});
```

## Note

The agent monkey-patches `console.error` globally and attributes messages to the nearest snoop-tagged element at the time of the call.
