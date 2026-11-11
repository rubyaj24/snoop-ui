# CSS Modules

CSS Modules are resolved through the stylesheet Vite injects in development and
through the original module source.

## What is read

- The generated class actually applied to the element.
- The winning declaration and resolved value from the CSSOM.
- The source module file and the best available line for the declaration.

## Source labels

Vite adds a development identifier to injected style tags, which lets Snoop map
the generated stylesheet back to `Card.module.css`. The line number is matched
against the parsed module source. When the match is ambiguous, the label is
`INFERRED`.

## Limits

- Dynamic class composition is read-only and labelled.
- Composed classes (`composes:`) are mapped on a best-effort basis.
- CSS-in-JS modules are not CSS Modules; their provenance is unknown.

## Related

- [Styling overview](README.md)
- [Schema reference](../schema.md)
