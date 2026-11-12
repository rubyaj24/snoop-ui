import { z } from 'zod';

export const ConfidenceSchema = z.enum(['EXTRACTED', 'INFERRED']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const PositionSchema = z.object({
  line: z.number().int().positive(),
  col: z.number().int().positive(),
});
export type Position = z.infer<typeof PositionSchema>;

export const RangeSchema = z.object({
  start: PositionSchema,
  end: PositionSchema,
});
export type SourceRange = z.infer<typeof RangeSchema>;

export const PosixPathSchema = z
  .string()
  .min(1)
  .refine((value) => !value.includes('\\'), 'Use POSIX path separators');
export type PosixPath = z.infer<typeof PosixPathSchema>;

export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
