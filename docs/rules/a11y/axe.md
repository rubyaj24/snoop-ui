# a11y/axe

## Summary

Reports accessibility violations detected by [axe-core](https://github.com/dequelabs/axe-core) on the selected element.

## Category

Accessibility

## Severity

`off` by default (configurable to `warning` or `error`)

## What it detects

axe-core violations on the selected element, including but not limited to:

- **Missing labels**: `<input>`, `<select>`, `<textarea>` without associated `<label>`
- **Low contrast**: Text below WCAG thresholds (complements `a11y/contrast`)
- **Missing alt text**: `<img>` without `alt` attribute
- **Keyboard accessibility**: Elements with `role="button"` but no keyboard handlers
- **ARIA issues**: Invalid roles, missing required attributes
- **Focus management**: Missing focus indicators, tab order issues
- **Landmarks**: Missing `<main>`, `<nav>`, `<header>`, `<footer>`

## Why it matters

axe-core is the industry-standard accessibility engine used by:

- Microsoft Accessibility Insights
- Google Lighthouse
- axe DevTools browser extension
- Major enterprise accessibility programs

Running axe in Snoop catches issues during development, not in audit.

## Fix

Fix each violation per axe-core's guidance. Common fixes:

- Add `<label for="id">` or wrap input in `<label>`
- Add `alt` to images, use `alt=""` for decorative
- Add `onKeyDown` for `role="button"` elements
- Fix ARIA attribute usage
- Ensure proper heading hierarchy

## Confidence

`INFERRED` — reported by axe-core, but false positives can occur in complex apps.

## Requirements

- Enable in config: `'a11y/axe': 'warning'`
- Works with Vite and, since 0.6.4, with Next.js
- Runs on the selected element only (not full page)

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'a11y/axe': 'warning', // 'off' by default
  },
});
```

## Performance note

axe-core (about 650 kB) is not part of the agent bundle. The agent fetches it
from the dev server, or the Snoop server with Next.js, the first time you select
an element, and reuses it afterwards. It does not know your rule settings, so it
loads axe-core even while this rule is `'off'`; the findings are then dropped by
the server. Nothing is loaded in production.
