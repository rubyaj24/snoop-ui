# component/extract-candidate

## Summary

Suggests extracting a component when JSX in a page or component file is large,
repeated, or made of hardcoded copy. The rule is read-only. It never edits
source.

## Category

Component structure

## Severity

`info` (configurable)

## What it detects

Snoop's scanner records the structure of every JSX block of four or more
nodes. The rule reports three kinds of finding.

| Kind        | Fires when                                                                                 | Confidence |
| ----------- | ------------------------------------------------------------------------------------------ | ---------- |
| `large`     | A block has at least `minNodes` nodes and `minDepth` levels.                               | EXTRACTED  |
| `repeated`  | Two or more blocks with at least `minRepeatNodes` nodes share the same structure.          | INFERRED   |
| `hardcoded` | A page block holds at least `minTextNodes` hardcoded text nodes and renders no components. | INFERRED   |

A node is a JSX element, a fragment, or a child `{expression}`. The structural
hash covers tag names, attribute names, and child shape. It ignores text,
attribute values, and expressions, so two cards that differ only in copy or
props count as the same structure.

```tsx
// src/pages/Home.tsx: 8 sections of plain markup in one block
<div>
  <section>
    <div>
      <h3>Block 1</h3>
      <p>Copy 1</p>
    </div>
  </section>
  {/* ... */}
</div>
```

Message example: `This JSX block has 33 elements nested 5 levels deep. Consider extracting it into a component (for example <Block1Section />).`

### Pages

A file is a page when its path matches `extractCandidate.pageGlobs`. The
defaults are `pages/**`, `src/pages/**`, `routes/**`, `src/routes/**`, and
`app/**/{page,layout,template}.*` (also under `src/`), plus the same folders
under `apps/*/` and `packages/*/` for monorepos. Matching uses the path
only. Snoop does not read framework config.

### Components

In a component file, a large block is reported when it is a part of the
component that covers 40% to under 100% of its nodes, or when the component
itself has more than `2 * minNodes` nodes. A component whose whole job is one
small block is never reported.

## Low-noise behavior

- Blocks under the thresholds, and files named `.test`, `.spec`, `.stories`, or `.d.ts`, are ignored.
- A block returned by a `.map()` callback, and blocks inside one, are never reported as repeated. The loop already repeats them.
- A block nested in an already reported block is not reported.
- A whole-component or whole-page block is reported only when nothing smaller in that scope qualifies and it has at least twice the threshold.
- At most five findings per file and 50 across the project, largest first.
- For repeated markup, the first occurrence is not reported. Each later occurrence points to it.

## Fingerprint

`component/extract-candidate:<kind>:<file>:<componentId>:<structuralHash>:<ordinal>`.
`<componentId>` is the component that renders the block (empty outside a
component). `<ordinal>` tells identical blocks in the same component apart, so
adding a copy in another component of the file does not change existing
fingerprints. The fingerprint has no line numbers, so adding lines above a block
keeps a baseline entry valid. Editing text or props inside a block keeps it too.
Changing the element structure creates a new fingerprint.

Since 0.6.4 the fingerprint includes `<componentId>`, so fingerprints from
earlier versions do not match. Baselines only arrived in 0.7, so no stored
baseline holds the old form.

## Fix

Move the block into its own component and pass the varying text and values as
props. The message includes a suggested name derived from the first heading in
the block, or from the enclosing component. Snoop only suggests. Write-back is
a v1 feature.

## Silence it

Add the fingerprint to the baseline, set the rule to `'off'`, or raise the
thresholds.

```ts
export default defineConfig({
  rules: {
    'component/extract-candidate': 'off',
  },
  extractCandidate: {
    minNodes: 40,
    minDepth: 5,
    minRepeatNodes: 8,
    minRepeatCount: 3,
    minTextNodes: 8,
    pageGlobs: ['src/screens/**'],
  },
});
```

## Configuration

| Option           | Default | Purpose                                             |
| ---------------- | ------- | --------------------------------------------------- |
| `minNodes`       | `25`    | Nodes needed for a large block.                     |
| `minDepth`       | `4`     | Nesting needed for a large block.                   |
| `minRepeatNodes` | `6`     | Nodes needed for a block to count as repeated.      |
| `minRepeatCount` | `2`     | Identical blocks needed to report repetition.       |
| `minTextNodes`   | `5`     | Hardcoded text nodes needed for page copy findings. |
| `pageGlobs`      | above   | Globs that mark a file as a page or route.          |

The thresholds only change which findings the rule reports, never
`manifest.json`. The scanner records every block with at least 6 elements, or a
page block with at least 5 text nodes, so thresholds below those values act as
6 and 5. `pageGlobs` is a scan input: it also marks pages as entry points for
the usage map, so changing it does change the manifest.
