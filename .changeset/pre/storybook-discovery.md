---
'@snoopui/core': minor
'@snoopui/adapter-vite': minor
'@snoopui/adapter-next': minor
'snoop-ui': minor
---

Snoop now reuses existing Storybook stories without Storybook installed. The scanner reads `.storybook/main.*` `stories` globs and CSF2/CSF3 story files as text (never executed), keeps literal `meta.args` and story args, marks stories with a custom `render`, `decorators`, `loaders` or `play` as needing Storybook, and links each file to its component through the `meta.component` import (Extracted) or the file name (Inferred). The manifest gains an optional `storybook` field. In `/ui`, a Storybook tab lists the selected component's stories as chips, renders the picked story in the isolated canvas with its args and the configured wrappers, and shows the current story, its args and which components have no stories. Without Storybook, the tab shows the `storybook init` command and the files it creates for you to copy and run; Snoop never runs it. The dashboard also refetches the isolation report after each scan.
