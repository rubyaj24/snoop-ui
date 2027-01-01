import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema } from './common.js';

/**
 * Static Storybook discovery. Snoop reads `.storybook/main.*` and the story
 * files as text (Babel AST), never executes them, and needs no Storybook
 * package. Everything here is a literal value or an explicit limitation.
 */

export const StoryLimitationKindSchema = z.enum([
  /** A custom `render` (CSF3) or a story function that does more than render the component with its args. */
  'render',
  'decorators',
  'loaders',
  'play',
  /** Anything else that cannot be reproduced without Storybook, such as a `component` Snoop cannot link. */
  'unsupported',
]);
export type StoryLimitationKind = z.infer<typeof StoryLimitationKindSchema>;

/** Why a story "needs Storybook to render". */
export const StoryLimitationSchema = z.object({
  kind: StoryLimitationKindSchema,
  /** Plain-language reason shown next to the story. */
  reason: z.string().min(1),
});
export type StoryLimitation = z.infer<typeof StoryLimitationSchema>;

export const StorySchema = z.object({
  /** `story:<file>#<exportName>`. */
  id: z.string().min(1),
  exportName: z.string().min(1),
  /** Display name: `name` / `storyName`, else the export name split into words. */
  name: z.string().min(1),
  loc: RangeSchema,
  /** Literal args with `meta.args` merged under the story's own args. */
  args: z.record(z.string(), z.json()).default({}),
  /** Arg names whose value is not a literal (functions, calls, references), sorted. Not reusable statically. */
  skippedArgs: z.array(z.string().min(1)).default([]),
  /** Empty when Snoop can render this story from the linked component and its args alone. */
  limitations: z.array(StoryLimitationSchema).default([]),
});
export type Story = z.infer<typeof StorySchema>;

export const StoryFileSchema = z.object({
  file: PosixPathSchema,
  /** CSF3 stories are objects; CSF2 stories are functions (`Template.bind({})`). */
  format: z.enum(['csf2', 'csf3']),
  /** `meta.title`, when it is a literal. */
  title: z.string().min(1).optional(),
  /** Local name of `meta.component`, for example `Button`. */
  componentName: z.string().min(1).optional(),
  /** Linked manifest component id. Absent when no component matches. */
  componentId: z.string().min(1).optional(),
  /** EXTRACTED: resolved from the `meta.component` import. INFERRED: matched by file name. */
  confidence: ConfidenceSchema.optional(),
  /** `meta.argTypes` when it is a literal object. */
  argTypes: z.record(z.string(), z.json()).default({}),
  stories: z.array(StorySchema).default([]),
});
export type StoryFile = z.infer<typeof StoryFileSchema>;

export const StorybookConfigStatusSchema = z.enum([
  /** `.storybook/main.*` was read and its `stories` globs used. */
  'read',
  /** `.storybook/main.*` exists but `stories` is not a static list; the default file patterns were used. */
  'unparseable',
  /** No `.storybook/main.*`; story files were found by file name. */
  'none',
]);
export type StorybookConfigStatus = z.infer<typeof StorybookConfigStatusSchema>;

/**
 * Present in the manifest only when a `.storybook/` config or at least one
 * story file exists, so projects without Storybook keep an unchanged manifest.
 */
export const StorybookInfoSchema = z.object({
  /** `.storybook/main.ts` and similar, relative to the project root. */
  configFile: PosixPathSchema.optional(),
  configStatus: StorybookConfigStatusSchema,
  /** The `stories` globs from the config, project-relative. Empty when not read. */
  globs: z.array(z.string().min(1)).default([]),
  files: z.array(StoryFileSchema).default([]),
});
export type StorybookInfo = z.infer<typeof StorybookInfoSchema>;
