# Tailwind CSS

Snoop supports Tailwind v3 and v4 without reimplementing the Tailwind engine.

## Values

Utility values come from the generated stylesheet the browser is using. That
keeps the reported value aligned with what the app actually renders.

## Tokens

- **Tailwind v3:** theme values come from Tailwind's own `resolveConfig`, so
  `theme.extend` and config files are respected.
- **Tailwind v4:** theme values come from CSS `@theme` variables and the
  generated stylesheet.

## Source labels

The class string in JSX supplies the source location. A utility match is
labelled `tailwind` with the element's own `file:line:col` and `INFERRED`,
because the generated utility rule has no stable source line. Dynamic class
names are read-only and labelled the same way.

## Fixtures

- `examples/demo-vite` uses Tailwind 4 CSS `@theme`.
- `examples/demo-legacy` uses a Tailwind 3 `tailwind.config.*` theme and
  exercises `resolveConfig`.

## Related

- [Styling overview](README.md)
- [Near token match](../rules/token-near-match.md)
- [Configuration](../config.md)
