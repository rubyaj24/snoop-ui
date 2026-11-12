import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema, compareStrings } from './common.js';
import { MANIFEST_VERSION } from './version.js';

export const PropSchema = z.object({
  name: z.string().min(1),
  type: z.string().optional(),
  required: z.boolean().default(false),
  defaultValue: z.string().optional(),
});
export type Prop = z.infer<typeof PropSchema>;

export const ComponentNodeSchema = z.object({
  id: z.string().min(1),
  kind: z.literal('component'),
  name: z.string().min(1),
  file: PosixPathSchema,
  exportName: z.string().optional(),
  loc: RangeSchema.optional(),
  props: z.array(PropSchema).default([]),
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

export const ManifestSchema = z.object({
  version: z.literal(MANIFEST_VERSION),
  tokens: TokenTableSchema.default({}),
  nodes: z.array(ComponentNodeSchema).default([]),
  edges: z.array(EdgeSchema).default([]),
  errors: z.array(ScanErrorSchema).default([]),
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
  };
}
