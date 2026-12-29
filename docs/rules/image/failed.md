# image/failed

## Summary

Reports when an `<img>` element fails to load (naturalWidth === 0).

## Category

Content correctness

## Severity

`warning` (configurable)

## What it detects

```tsx
// Broken URL
<img src="https://example.com/missing.png" alt="Logo" />

// 404 response
<img src="/assets/hero.jpg" alt="Hero" />

// CORS blocked
<img src="https://other-domain.com/image.png" alt="Image" />
```

The agent checks `HTMLImageElement.naturalWidth === 0` on measured elements.

## Why it matters

Failed images cause:

- Broken visual layout
- Missing critical content (product photos, icons, avatars)
- Poor user experience
- Accessibility issues (missing alt text context)
- SEO impact

## Fix

- Verify image URLs are correct and accessible
- Use fallback images: `<img src="..." onError={(e) => e.target.src = '/fallback.png'} />`
- Configure CDN/hosting to serve images correctly
- Handle CORS for cross-origin images
- Use placeholder services during development

## Confidence

`EXTRACTED` — directly measured from `naturalWidth` property.

## Baseline support

Baselines are not applied yet: `baseline` in `snoop.config.ts` only reserves the
path. Each finding carries a `fingerprint` that a baseline will match once it
lands; see [Baseline](../README.md#baseline). Until then, mute the rule in
config.

## Configuration

```ts
export default defineConfig({
  rules: {
    'image/failed': 'warning',
  },
});
```
