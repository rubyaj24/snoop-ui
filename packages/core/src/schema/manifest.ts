import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema, compareStrings } from './common.js';
import { StorybookInfoSchema } from './stories.js';
import { MANIFEST_VERSION } from './version.js';

export const PropSchema = z.object({
  name: z.string().min(1),
  type: z.string().optional(),
  required: z.boolean().default(false),
  defaultValue: z.string().optional(),
});
export type Prop = z.infer<typeof PropSchema>;

export const IsolationNeedKindSchema = z.enum(['context', 'hook', 'router', 'store', 'theme']);
export type IsolationNeedKind = z.infer<typeof IsolationNeedKindSchema>;

/** Something a component reads that a wrapper must provide in isolation. */
export const IsolationNeedSchema = z.object({
  /** The context object, hook, or component the source uses, for example `ThemeContext` or `useQuery`. */
  symbol: z.string().min(1),
  kind: IsolationNeedKindSchema,
  /** EXTRACTED: read directly from a `useContext(X)` call, `<X.Consumer>`, or a known library import. INFERRED: a local hook matched by name. */
  confidence: ConfidenceSchema,
  /** `symbol · File.tsx:line`, shown as evidence in the dashboard. */
  evidence: z.string().min(1),
  /** Wrapper that usually provides it, for example `QueryClientProvider`. Absent when unknown. */
  provider: z.string().min(1).optional(),
});
export type IsolationNeed = z.infer<typeof IsolationNeedSchema>;

export const IsolationLimitationKindSchema = z.enum([
  'async-server-component',
  'route-file',
  'server-only',
]);
export type IsolationLimitationKind = z.infer<typeof IsolationLimitationKindSchema>;

export const IsolationLimitationSchema = z.object({
  kind: IsolationLimitationKindSchema,
  confidence: ConfidenceSchema,
  /** Plain-language reason, for example "Async server component: needs server data". */
  reason: z.string().min(1),
  evidence: z.string().min(1),
});
export type IsolationLimitation = z.infer<typeof IsolationLimitationSchema>;

/**
 * Static isolation analysis for one component. Omitted when the component needs
 * nothing and has no known limitation, so most nodes carry no `isolation` field.
 */
export const IsolationInfoSchema = z.object({
  needs: z.array(IsolationNeedSchema).default([]),
  limitation: IsolationLimitationSchema.optional(),
});
export type IsolationInfo = z.infer<typeof IsolationInfoSchema>;

export const ComponentNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.literal('component'),
  name: z.string().min(1),
  file: PosixPathSchema,
  exportName: z.string().optional(),
  loc: RangeSchema.optional(),
  props: z.array(PropSchema).default([]),
  isolation: IsolationInfoSchema.optional(),
});
export type ComponentNode = z.infer<typeof ComponentNodeSchema>;

export const EdgeRelationSchema = z.enum(['renders', 'imports']);
export type EdgeRelation = z.infer<typeof EdgeRelationSchema>;

export const EdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  relation: EdgeRelationSchema,
  confidence: ConfidenceSchema,
});
export type Edge = z.infer<typeof EdgeSchema>;

export const ScanErrorSchema = z.object({
  code: z.string().min(1),
  file: PosixPathSchema,
  message: z.string().min(1),
});
export type ScanError = z.infer<typeof ScanErrorSchema>;

export const TokenTableSchema = z.record(z.string(), z.string());
export type TokenTable = z.infer<typeof TokenTableSchema>;

export const UsageMapSchema = z.record(z.string(), z.array(z.string()));
export type UsageMap = z.infer<typeof UsageMapSchema>;

export const DeadComponentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  file: z.string().min(1),
  exportName: z.string().optional(),
});
export type DeadComponent = z.infer<typeof DeadComponentSchema>;

export const UnusedExportSchema = z.object({
  file: z.string().min(1),
  exportName: z.string().min(1),
  reason: z.enum(['barrel-file', 're-export', 'unused']),
});
export type UnusedExport = z.infer<typeof UnusedExportSchema>;

export const SpecificitySchema = z.object({
  id: z.number().int().nonnegative(),
  class: z.number().int().nonnegative(),
  type: z.number().int().nonnegative(),
});

export const CascadeEntrySchema = z.object({
  elementSrc: z.string(),
  property: z.string(),
  computedValue: z.string(),
  winningSource: z.object({
    kind: z.enum(['inline', 'stylesheet', 'css-module', 'tailwind', 'unknown']),
    confidence: z.enum(['EXTRACTED', 'INFERRED']),
    file: z.string().optional(),
    line: z.number().int().positive().optional(),
    col: z.number().int().positive().optional(),
    selector: z.string().optional(),
    atRules: z.array(z.string()).optional(),
    candidates: z.number().optional(),
  }),
  losingSources: z
    .array(
      z.object({
        kind: z.enum(['inline', 'stylesheet', 'css-module', 'tailwind', 'unknown']),
        confidence: z.enum(['EXTRACTED', 'INFERRED']),
        file: z.string().optional(),
        line: z.number().int().positive().optional(),
        col: z.number().int().positive().optional(),
        selector: z.string().optional(),
        atRules: z.array(z.string()).optional(),
        candidates: z.number().optional(),
      }),
    )
    .default([]),
  specificity: SpecificitySchema,
  layer: z.string().optional(),
  inherited: z.boolean().default(false),
});
export type CascadeEntry = z.infer<typeof CascadeEntrySchema>;

export const ImpactGraphSchema = z.object({
  tokenToRules: z.record(z.string(), z.array(z.string())).default({}),
  ruleToComponents: z.record(z.string(), z.array(z.string())).default({}),
  componentToTokens: z.record(z.string(), z.array(z.string())).default({}),
  circularTokens: z.array(z.array(z.string())).default([]),
  unusedTokens: z.array(z.string()).default([]),
});
export type ImpactGraph = z.infer<typeof ImpactGraphSchema>;

export const ManifestJsxBlockSchema = z.object({
  file: PosixPathSchema,
  range: RangeSchema,
  nodes: z.number().int().positive(),
  depth: z.number().int().positive(),
  hash: z.string().min(1),
  /** Component id of the smallest enclosing component, or null. */
  component: z.string().min(1).nullable(),
  isPage: z.boolean(),
  textNodes: z.number().int().nonnegative(),
  componentUsages: z.number().int().nonnegative(),
  root: z.boolean(),
  mapRoot: z.boolean(),
  inLoop: z.boolean(),
  componentNodes: z.number().int().positive(),
  heading: z.string().min(1).optional(),
});
export type ManifestJsxBlock = z.infer<typeof ManifestJsxBlockSchema>;

/** One JSX call site of a component: where `<Target />` is written. */
export const UsageSiteSchema = z.object({
  /** Component id that is rendered. */
  target: z.string().min(1),
  /** Component id of the smallest enclosing component, or null at module level. */
  from: z.string().min(1).nullable(),
  file: PosixPathSchema,
  line: z.number().int().positive(),
  col: z.number().int().positive(),
  /** Attribute names passed at this call site, sorted; `children` when it has children. */
  props: z.array(z.string().min(1)).default([]),
  /** The call spreads props, so other props may be passed too. */
  spread: z.boolean().default(false),
});
export type UsageSite = z.infer<typeof UsageSiteSchema>;

export const ManifestSchema = z.object({
  version: z.literal(MANIFEST_VERSION),
  tokens: TokenTableSchema.default({}),
  nodes: z.array(ComponentNodeSchema).default([]),
  edges: z.array(EdgeSchema).default([]),
  errors: z.array(ScanErrorSchema).default([]),
  usageMap: UsageMapSchema.default({}),
  usageSites: z.array(UsageSiteSchema).default([]),
  deadComponents: z.array(DeadComponentSchema).default([]),
  unusedExports: z.array(UnusedExportSchema).default([]),
  jsxBlocks: z.array(ManifestJsxBlockSchema).default([]),
  /** Static Storybook discovery. Omitted when the project has no `.storybook/` and no story files. */
  storybook: StorybookInfoSchema.optional(),
  cascade: z.array(CascadeEntrySchema).default([]),
  impactGraph: ImpactGraphSchema.default({
    tokenToRules: {},
    ruleToComponents: {},
    componentToTokens: {},
    circularTokens: [],
    unusedTokens: [],
  }),
});
export type Manifest = z.infer<typeof ManifestSchema>;

/**
 * Produce deterministic manifest output for golden tests, CI diffs, and
 * reproducible `snoop scan` results.
 */
export function sortManifest(manifest: Manifest): Manifest {
  return {
    ...manifest,
    tokens: Object.fromEntries(
      Object.entries(manifest.tokens).sort(([a], [b]) => compareStrings(a, b)),
    ),
    nodes: [...manifest.nodes].sort((a, b) => compareStrings(a.id, b.id)),
    edges: [...manifest.edges].sort((a, b) => {
      const left = `${a.from}\u0000${a.to}\u0000${a.relation}`;
      const right = `${b.from}\u0000${b.to}\u0000${b.relation}`;
      return compareStrings(left, right);
    }),
    errors: [...manifest.errors].sort((a, b) => {
      const left = `${a.file}\u0000${a.code}\u0000${a.message}`;
      const right = `${b.file}\u0000${b.code}\u0000${b.message}`;
      return compareStrings(left, right);
    }),
    usageMap: Object.fromEntries(
      Object.entries(manifest.usageMap ?? {}).sort(([a], [b]) => compareStrings(a, b)),
    ),
    usageSites: [...(manifest.usageSites ?? [])].sort(
      (a, b) =>
        compareStrings(a.target, b.target) ||
        compareStrings(a.file, b.file) ||
        a.line - b.line ||
        a.col - b.col,
    ),
    deadComponents: [...(manifest.deadComponents ?? [])].sort((a, b) =>
      compareStrings(`${a.file}\u0000${a.name}`, `${b.file}\u0000${b.name}`),
    ),
    unusedExports: [...(manifest.unusedExports ?? [])].sort((a, b) =>
      compareStrings(`${a.file}\u0000${a.exportName}`, `${b.file}\u0000${b.exportName}`),
    ),
    jsxBlocks: [...(manifest.jsxBlocks ?? [])].sort(
      (a, b) =>
        compareStrings(a.file, b.file) ||
        a.range.start.line - b.range.start.line ||
        a.range.start.col - b.range.start.col ||
        b.nodes - a.nodes ||
        compareStrings(a.hash, b.hash),
    ),
  };
}
