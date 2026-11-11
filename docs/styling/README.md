# Styling

Snoop resolves styles in two layers:

1. **Runtime:** read the browser's stylesheets and test each rule against the
   selected element. This gives the winning declaration, overridden values, and
   specificity regardless of which tool produced the CSS.
2. **Static:** map each source to a file and line so values carry a label such
   as `padding 16px from .card in Card.module.css:12`.

The MVP supports the following sources:

- [Inline styles](inline.md)
- [Global CSS](global-css.md)
- [CSS Modules](css-modules.md)
- [Tailwind CSS](tailwind.md)

CSS-in-JS values may appear through the runtime layer, but source provenance is
labelled unknown in the MVP. Shadow DOM is out of scope.

## Shared rules

- A rule that styles many elements is shown as shared, with the affected count,
  before any edit.
- Dynamic class names from `clsx`, `cva`, or ternaries are read-only and
  labelled.
- Ambiguous source lines are marked `INFERRED`.
- Measured values are reported as the browser sees them; display rounding is a
  presentation concern, not a data change.

## Related

- [Concepts](../concepts.md)
- [Rules](../rules/README.md)
