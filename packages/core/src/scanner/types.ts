import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema } from '../schema/common.js';
import { StorySchema } from '../schema/stories.js';
import { IsolationNeedSchema, IsolationLimitationSchema, PropSchema } from '../schema/manifest.js';

/**
 * Internal analysis produced for one source file. This shape is cached on disk,
 * so bump the cache version whenever it changes.
 */
export const ComponentAnalysisSchema = z.object({
  name: z.string().min(1),
  /** Every name this component is exported under, including `default`. */
  exportNames: z.array(z.string().min(1)).min(1),
  loc: RangeSchema,
  /** Character offsets, used to attribute JSX to the smallest containing component. */
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  props: z.array(PropSchema),
  /** Static provider and context needs, found by `collectIsolation`. */
  isolationNeeds: z.array(IsolationNeedSchema).default([]),
  /** A limitation visible in this file alone. `route-file` is added by the scanner. */
  isolationLimitation: IsolationLimitationSchema.optional(),
});
export type ComponentAnalysis = z.infer<typeof ComponentAnalysisSchema>;

export const ImportBindingSchema = z.object({
  source: z.string().min(1),
  /** `default`, `*`, or the imported export name. */
  imported: z.string().min(1),
  local: z.string().min(1),
});
export type ImportBinding = z.infer<typeof ImportBindingSchema>;

export const JsxUsageSchema = z.object({
  local: z.string().min(1),
  member: z.string().min(1).optional(),
  start: z.number().int().nonnegative(),
  loc: RangeSchema,
  /** Attribute names passed at this call site, sorted. `children` when it has children. */
  props: z.array(z.string().min(1)).default([]),
  /** The call spreads props (`{...rest}`), so the passed set is not fully known. */
  spread: z.boolean().default(false),
});
export type JsxUsage = z.infer<typeof JsxUsageSchema>;

export const InlineStyleAnalysisSchema = z.object({
  /** `file:line:col` of the tagged JSX element. */
  src: z.string().min(1),
  file: PosixPathSchema,
  range: RangeSchema,
  /** EXTRACTED for an object literal, INFERRED for a spread or expression. */
  confidence: ConfidenceSchema,
});
export type InlineStyleAnalysis = z.infer<typeof InlineStyleAnalysisSchema>;

export const ReExportSchema = z.object({
  /**
   * The name in the source module (`Foo` in `export { Foo as Bar } from './x'`,
   * `default` in `export { default as Bar } from './x'`). `*` for `export * from './x'`.
   */
  local: z.string().min(1),
  /** The name this file exports it as (`Bar` in the examples above). `*` for a star export. */
  exported: z.string().min(1),
  /** The source file path (relative to cwd). */
  source: z.string().min(1),
});
export type ReExport = z.infer<typeof ReExportSchema>;

export const JsxBlockSchema = z.object({
  range: RangeSchema,
  /** Character offsets, used to attribute the block to its enclosing component. */
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
  /** JSX elements, fragments, and child expression containers in the block. */
  nodes: z.number().int().positive(),
  /** Deepest element nesting; the block root is depth 1. */
  depth: z.number().int().positive(),
  /** Structural hash. Text, attribute values, and expressions are ignored. */
  hash: z.string().regex(/^[a-f0-9]{16}$/),
  /** Hardcoded visible text: text children and `alt`/`title`/`placeholder`/`aria-label` strings. */
  textNodes: z.number().int().nonnegative(),
  /** Elements whose tag is a component (capitalized or member name). */
  componentUsages: z.number().int().nonnegative(),
  /** The block is not nested in another JSX element. */
  root: z.boolean(),
  /** The block is the item returned by a `.map()` callback. */
  mapRoot: z.boolean(),
  /** The block renders inside a `.map()` callback. */
  inLoop: z.boolean(),
  /** Smallest enclosing component, or null. */
  component: z.string().min(1).nullable(),
  /** Total nodes of all root blocks in the enclosing component (or file when null). */
  componentNodes: z.number().int().positive(),
  /** First heading text in the block, shortened. */
  heading: z.string().min(1).optional(),
});
export type JsxBlock = z.infer<typeof JsxBlockSchema>;

export const FileAnalysisSchema = z.object({
  file: PosixPathSchema,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  components: z.array(ComponentAnalysisSchema),
  imports: z.array(ImportBindingSchema),
  usages: z.array(JsxUsageSchema),
  inlineStyles: z.array(InlineStyleAnalysisSchema).default([]),
  /** Re-exports from this file (for barrel files). */
  reExports: z.array(ReExportSchema).default([]),
  /** Literal specifiers of `import('./x')` calls, such as `lazy(() => import('./Page'))`. */
  dynamicImports: z.array(z.string().min(1)).default([]),
  /** Capitalized identifiers passed as values (props, object fields, array items, call arguments). */
  references: z.array(z.string().min(1)).default([]),
  /** Hardcoded JSX structure used by `component/extract-candidate`. */
  jsxBlocks: z.array(JsxBlockSchema).default([]),
});
export type FileAnalysis = z.infer<typeof FileAnalysisSchema>;

/** Cached analysis of one story file. Linking to components happens per scan. */
export const StoryFileAnalysisSchema = z.object({
  file: PosixPathSchema,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  format: z.enum(['csf2', 'csf3']),
  title: z.string().min(1).optional(),
  /** Local identifier of `meta.component`. */
  componentLocal: z.string().min(1).optional(),
  imports: z.array(ImportBindingSchema),
  argTypes: z.record(z.string(), z.json()).default({}),
  stories: z.array(StorySchema),
  /** Plain-language notes about things Snoop could not read in this file. */
  warnings: z.array(z.string()).default([]),
});
export type StoryFileAnalysis = z.infer<typeof StoryFileAnalysisSchema>;

export const SCANNER_CACHE_VERSION = 9 as const;

export const ScannerCacheSchema = z.object({
  version: z.literal(SCANNER_CACHE_VERSION),
  files: z.record(PosixPathSchema, FileAnalysisSchema),
  /** Story files, analyzed separately from components. */
  stories: z.record(PosixPathSchema, StoryFileAnalysisSchema).default({}),
});
export type ScannerCache = z.infer<typeof ScannerCacheSchema>;
