import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema } from '../schema/common.js';
import { PropSchema } from '../schema/manifest.js';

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

export const FileAnalysisSchema = z.object({
  file: PosixPathSchema,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  components: z.array(ComponentAnalysisSchema),
  imports: z.array(ImportBindingSchema),
  usages: z.array(JsxUsageSchema),
  inlineStyles: z.array(InlineStyleAnalysisSchema).default([]),
});
export type FileAnalysis = z.infer<typeof FileAnalysisSchema>;

export const SCANNER_CACHE_VERSION = 2 as const;

export const ScannerCacheSchema = z.object({
  version: z.literal(SCANNER_CACHE_VERSION),
  files: z.record(PosixPathSchema, FileAnalysisSchema),
});
export type ScannerCache = z.infer<typeof ScannerCacheSchema>;
