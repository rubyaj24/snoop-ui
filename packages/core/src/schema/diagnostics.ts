import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema, compareStrings } from './common.js';
import { DIAGNOSTICS_VERSION } from './version.js';

export const SeveritySchema = z.enum(['info', 'warning', 'error']);
export type Severity = z.infer<typeof SeveritySchema>;

export const DiagnosticFixSchema = z.object({
  kind: z.literal('replace'),
  text: z.string(),
});
export type DiagnosticFix = z.infer<typeof DiagnosticFixSchema>;

export const DiagnosticSchema = z.object({
  code: z.string().min(1),
  severity: SeveritySchema,
  confidence: ConfidenceSchema,
  file: PosixPathSchema,
  range: RangeSchema,
  message: z.string().min(1),
  fix: DiagnosticFixSchema.optional(),
  /**
   * Stable identifier for baselines. It must not include line numbers, so an
   * edit elsewhere in the file does not resurface a known issue.
   */
  fingerprint: z.string().min(1),
});
export type Diagnostic = z.infer<typeof DiagnosticSchema>;

export const DiagnosticsFileSchema = z.object({
  version: z.literal(DIAGNOSTICS_VERSION),
  diagnostics: z.array(DiagnosticSchema).default([]),
});
export type DiagnosticsFile = z.infer<typeof DiagnosticsFileSchema>;

/**
 * Baseline file format. Contains fingerprints of diagnostics that are considered
 * "known" and should be hidden by default. Fingerprints are stable across line
 * shifts because rules compute them without line numbers.
 */
export const BaselineSchema = z.object({
  version: z.literal(1),
  /**
   * Fingerprints of known diagnostics, sorted and unique. No timestamp, so the
   * committed file only changes when the set of known issues changes.
   */
  fingerprints: z.array(z.string().min(1)).default([]),
});
export type Baseline = z.infer<typeof BaselineSchema>;

/** The default baseline file, relative to the project root. */
export const DEFAULT_BASELINE_PATH = '.snoop/baseline.json';

/** Build a baseline from diagnostics: unique, sorted fingerprints. */
export function createBaseline(diagnosticsFile: DiagnosticsFile): Baseline {
  const fingerprints = [...new Set(diagnosticsFile.diagnostics.map((d) => d.fingerprint))];
  return { version: 1, fingerprints: fingerprints.sort(compareStrings) };
}

/**
 * Result of applying a baseline to a diagnostics file.
 */
export interface BaselineResult {
  /** Diagnostics not in the baseline (new or changed issues). */
  visible: Diagnostic[];
  /** Diagnostics that match the baseline (known issues). */
  baselined: Diagnostic[];
  /** Total count of baselined diagnostics. */
  baselinedCount: number;
}

/**
 * Apply a baseline to a diagnostics file. Returns visible (non-baselined)
 * diagnostics and the count of baselined ones.
 */
export function applyBaseline(
  diagnosticsFile: DiagnosticsFile,
  baseline: Baseline,
): BaselineResult {
  const baselineSet = new Set(baseline.fingerprints);
  const visible: Diagnostic[] = [];
  const baselined: Diagnostic[] = [];

  for (const diagnostic of diagnosticsFile.diagnostics) {
    if (baselineSet.has(diagnostic.fingerprint)) {
      baselined.push(diagnostic);
    } else {
      visible.push(diagnostic);
    }
  }

  return {
    visible,
    baselined,
    baselinedCount: baselined.length,
  };
}

export function sortDiagnostics(file: DiagnosticsFile): DiagnosticsFile {
  return {
    ...file,
    diagnostics: [...file.diagnostics].sort((a, b) => {
      const left = `${a.file}\u0000${String(a.range.start.line).padStart(8, '0')}\u0000${a.code}\u0000${a.fingerprint}`;
      const right = `${b.file}\u0000${String(b.range.start.line).padStart(8, '0')}\u0000${b.code}\u0000${b.fingerprint}`;
      return compareStrings(left, right);
    }),
  };
}
