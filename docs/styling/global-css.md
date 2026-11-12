# Global CSS

Global CSS is parsed statically for provenance and matched at runtime for the
real cascade.

## What is read

- Selector text, declarations, and source ranges.
- Media, supports, container, and layer conditions.
- Specificity, source order, and `!important`.
- The winning declaration per property.

## Source labels

A declaration is labelled with its selector and file/line when the match is
unambiguous. Duplicate selectors are marked `INFERRED` rather than guessed.

## Limits

- Cross-origin stylesheets cannot be inspected through the CSSOM.
- Shadow DOM is out of scope.
- CSS layers and nesting are handled on a best-effort basis in the MVP and
  covered by fixtures.

## Related

- [Styling overview](README.md)
- [Rules overview](../rules/README.md)
