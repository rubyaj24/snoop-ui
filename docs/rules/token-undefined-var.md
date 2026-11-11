# Undefined CSS variable

**Code:** `token/undefined-var`

Flags a `var(--name)` reference whose variable is not defined in the scanned
sources, with a did-you-mean suggestion.

## Why it matters

A missing custom property silently falls back to the browser default or to
nothing, which produces a style that is hard to trace.

## Bad and good

```css
/* Bad: defined token is --space-3 */
.card {
  padding: var(--spce-3);
}

/* Good */
.card {
  padding: var(--space-3);
}
```

## When it fires

- A `var()` reference cannot be resolved from scanned CSS or the Tailwind theme.
- The name is not defined by an inline style or a runtime source Snoop knows
  about.

It deliberately does not fire when the variable is defined anywhere in the
scanned set, even if the definition is in a different file. The finding is
`INFERRED` because runtime definitions can exist outside the static scan.

## Severity and confidence

Warning, `INFERRED`.

## Fix

The diagnostic suggests the closest token name using string distance. The MVP
does not apply it.

## Configure

```ts
export default {
  rules: {
    'token/undefined-var': 'off',
  },
};
```

## Related

- [Rules overview](README.md)
- [Concepts](../concepts.md)
- [Configuration](../config.md)
