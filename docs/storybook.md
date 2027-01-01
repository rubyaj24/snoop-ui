# Storybook

Snoop reuses the stories you already have. It reads `.storybook/` and your
story files as text, lists each component's stories, and renders the simple
ones in its own isolated canvas. Storybook does not need to be installed or
running, and Snoop never edits `.storybook/` or any story file.

## What Snoop reads

1. **Story files.** When `.storybook/main.{ts,js,mjs,cjs,mts,cts}` exists,
   Snoop reads its `stories` list: string globs, `!` exclusions and
   `{ directory, files }` entries, resolved relative to `.storybook/`. Entries
   outside the project root are skipped. When there is no config, or its
   `stories` list is built at runtime (for example with `path.join` or a
   function call), Snoop looks for `**/*.stories.{js,jsx,ts,tsx}` and
   `**/*.story.{js,jsx,ts,tsx}` and records a `storybook/config` warning.
   `node_modules`, build output and `storybook-static/` are always skipped.
2. **Meta.** From the default export: `title`, `component`, `args`,
   `argTypes`, `includeStories` and `excludeStories`, when they are literal
   values. `satisfies Meta<...>`, `as` casts and a `const meta = {...}`
   binding are followed.
3. **Stories.** Every named export is a story (CSF3 objects and CSF2
   functions, including `Template.bind({})` with `Story.args = {...}`).
   The display name is `name` or `storyName`, else the export name split into
   words (`WithIcon` becomes `With Icon`).

The config and the story files are parsed with Babel. Snoop never imports or
runs them, so nothing in them executes.

## Args

Story args are merged over `meta.args`. Only literal values are kept: strings,
numbers, booleans, `null`, and arrays or objects of those. `{...Primary.args}`
and `{...Primary}` from the same file are followed. An arg whose value is a
function, a variable or a call (for example `onClick: fn()`) is listed in
`skippedArgs` and left out; the dashboard says which ones.

## Which stories Snoop renders

Snoop renders a story by mounting the linked component with the story's
literal args, inside the same canvas and `isolation.providers` wrappers as the
Canvas tab. This needs no Storybook package.

The canvas URL carries only the component and the story id. The canvas fetches
the args from `GET /__snoop/stories` on its own origin (with Next.js, the
`withSnoop()` proxy provides `/__snoop`), so large args and large cookies do
not grow the request line. Args over 1 MB are not previewed. A canvas served
from a different origin than the Snoop server (an absolute-port setup) cannot
reach the endpoint and shows a message saying so.

A story is marked **needs Storybook to render**, with the reason, when it (or
its meta) has:

- a custom `render` function, or a CSF2 story function, that does more than
  `(args) => <Component {...args} />`
- `decorators`
- `loaders`
- a `play` function

These stories are listed but not rendered. Run your Storybook to see them.

## Linking stories to components

- **Extracted:** `meta.component` is an imported identifier and the import
  resolves (through relative paths, aliases and barrels) to a component in the
  manifest.
- **Inferred:** otherwise, a component in the same folder whose file name
  matches the story file (`Button.stories.tsx` and `Button.tsx`), or a
  component with a unique name matching the file name or the last segment of
  `title`.

A story file that matches no component is still in the manifest, without a
`componentId`.

## In the dashboard

Select a component and open the **Storybook** tab next to Canvas and App. See
the [UI reference](ui-reference.md#storybook-tab).

## Setting up Storybook

When a project has no `.storybook/` folder and no story files, the Storybook
tab shows **Storybook not found** and a **Set up Storybook…** panel with the
official installer for pnpm, npm or yarn:

```bash
pnpm dlx storybook@latest init
```

It also lists what the installer usually creates or changes
(`.storybook/main.ts`, `.storybook/preview.ts`, example stories under
`src/stories/`, and `package.json` devDependencies and scripts). Snoop only
shows and copies the command. It starts no process and writes no file;
approving means you run the command yourself in the project root. The next
scan picks up the new stories.

Story discovery does not depend on `include` or `exclude`. Story files do not
need to be part of the component scan: the default `exclude` skips
`*.stories.*` and `*.story.*`, so those files are not listed as components.

## Manifest

Discovery is stored in the manifest `storybook` field, which is omitted for
projects without Storybook. See the [schema reference](schema.md#manifest).
