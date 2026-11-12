# CSS Modules

CSS Modules are resolved through the stylesheet Vite injects in development and
through the original module source.

## What is read

- The generated class actually applied to the element.
- The winning declaration and resolved value from the CSSOM.
- The source module file and the best available line for the declaration.

## Source labels

The plugin asks Vite's dev server for the compiled CSS Module through
`server.transformRequest`, so the class map comes from the same transform the
app runs. Snoop parses the generated exports into an original-to-generated class
map and records the generated selector as `runtimeSelector` on each rule. The
runtime agent reports the generated classes on the element, so a matched rule
maps back to the original `.card` selector and its line in `Card.module.css`.
When two source rules could produce the same runtime selector, the label is
`INFERRED`.

## Limits

- Dynamic class composition is read-only and labelled.
- Composed classes (`composes:`) are mapped on a best-effort basis.
- CSS-in-JS modules are not CSS Modules; their provenance is unknown.

## Related

- [Styling overview](README.md)
- [Schema reference](../schema.md)
