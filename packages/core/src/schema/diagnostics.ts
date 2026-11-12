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
