# style/redundant-rules

**Purpose:** Detect duplicate CSS rules with identical declarations.

## Why it matters

When multiple CSS rules define the same declarations, it bloats the stylesheet
and makes maintenance harder. This rule identifies opportunities to merge
redundant rules into a single rule.

## Bad example

```css
/* Two separate rules with identical declarations */
.button-primary {
  padding: 8px 16px;
  background-color: var(--color-primary);
  border-radius: 4px;
}

.secondary-button {
  padding: 8px 16px;
  background-color: var(--color-secondary);
  border-radius: 4px;
}
```

## Good example

```css
/* Merged into a single rule with shared declarations */
.common-button {
  padding: 8px 16px;
  border-radius: 4px;
}

.button-primary {
  background-color: var(--color-primary);
}

.secondary-button {
  background-color: var(--color-secondary);
}
```

## When it fires

- Two or more CSS rules have identical normalized declaration sets
- The declarations are compared after sorting by property name and joining with `||`
- Rules from the same stylesheet or different stylesheets are detected
- The rule considers all rules in the style index (inline styles, CSS Modules,
  global CSS, Tailwind-generated styles)

## When it deliberately does not fire

- Rules have different property order (order-insensitive comparison is used)
- Rules affect different elements or selectors (the rule compares declaration sets, not selectors)
- The style index contains fewer than 2 rules
- All rules are already marked as `!important` with different values

## Severity and confidence

- **Severity:** `info` (configurable via `snoop.config.ts` `rules` setting)
- **Confidence:** `EXTRACTED` — declarations are read directly from the stylesheet source

## Automatic fix

No automatic fix is provided — merging CSS rules requires manual review to
ensure the combined rule doesn't change the cascade behavior or specificity
hierarchy. Consider using CSS preprocessor mixins or CSS custom properties to
share common declarations.

## Configuration

```ts
// snoop.config.ts
export default defineConfig({
  rules: {
    'style/redundant-rules': 'info', // 'error' | 'warning' | 'info' | 'off'
  },
});
```

## Diagnostic example

```json
{
  "code": "style/redundant-rules",
  "severity": "info",
  "confidence": "EXTRACTED",
  "file": "src/components/Button.css",
  "range": {
    "start": { "line": 12, "col": 1 },
    "end": { "line": 12, "col": 20 }
  },
  "message": "Redundant CSS rule at src/components/Button.css: similar declarations found at src/components/GroupButton.css. Consider merging.",
  "fingerprint": "style/redundant-rules:src/components/Button.css:padding:8px 16px:background-color:var(--color-primary):border-radius:4px||"
}
```
