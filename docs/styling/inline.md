# Inline styles

Snoop reads inline styles from the rendered element and maps them back to the
JSX `style` object in source.

## What is read

- The declarations the browser applied.
- The resolved value of each declaration.
- The source file and range of the `style` prop.

The static index records the range of each intrinsic JSX `style` attribute. The
resolver keys on the element's `data-snoop-src`, so an inline value points at
the attribute that produced it rather than at the component.

## What is editable

Nothing in the MVP. Inline-style editing arrives in v1 after round-trip tests
pass.

## Limits

- Styles produced by spreading a dynamic object are labelled `INFERRED`.
- CSS custom properties set inline can define tokens at runtime; the static
  token table may not know about them.

## Related

- [Styling overview](README.md)
- [Schema reference](../schema.md)
