# Near token match

**Code:** `token/near-match`

Flags a length that is close to a design token but not equal to it.

## Why it matters

Near matches are usually typos or stale values. They look intentional and are
easy to miss in review.

## Bad and good

```css
/* Bad: --space-3 is 12px; tolerance is 1px */
.card {
  padding: 13px;
}

/* Good */
.card {
  padding: var(--space-3);
}
```

## When it fires

- A length value is within `tolerance.px` of exactly one token.
- The nearest token is unambiguous.

It deliberately does not compare colours in the MVP; colour distance is too
subjective to flag safely. It also skips values that sit between two tokens with
no clear winner.

## Severity and confidence

Warning, `INFERRED`. The match is a suggestion, not a fact.

## Fix

The diagnostic carries a suggested token replacement. Applying it is v1 work.

## Configure

```ts
export default {
  tolerance: { px: 1 },
  rules: {
    'token/near-match': 'off',
  },
};
```

## Related

- [Rules overview](README.md)
- [Tailwind CSS](../styling/tailwind.md)
- [Configuration](../config.md)
