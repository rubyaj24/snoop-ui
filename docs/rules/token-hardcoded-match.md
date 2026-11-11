# Hardcoded token match

**Code:** `token/hardcoded-match`

Flags a hardcoded value that exactly matches a design token.

## Why it matters

A hardcoded value that duplicates a token drifts when the token changes. The
value is correct today and wrong after the next design update.

## Bad and good

```css
/* Bad */
.card {
  padding: 12px;
}

/* Good */
.card {
  padding: var(--space-3);
}
```

## When it fires

- A length or colour declaration exactly matches a resolved token value.
- The declaration is in scanned CSS and the token is unambiguous.

It deliberately does not fire when the value is the token definition itself, or
when the token is defined only in runtime code that the static scan cannot see.

## Severity and confidence

Warning, `EXTRACTED` when the value and token are both read directly from source.

## Fix

The diagnostic carries a suggested replacement such as `var(--space-3)`.
Applying it is v1 work; the MVP only displays and copies the suggestion.

## Configure

```ts
export default {
  rules: {
    'token/hardcoded-match': 'off',
  },
};
```

## Related

- [Rules overview](README.md)
- [Concepts](../concepts.md)
- [Schema reference](../schema.md)
