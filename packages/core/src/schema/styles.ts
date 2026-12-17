import { z } from 'zod';
import { ConfidenceSchema, PosixPathSchema, RangeSchema, compareStrings } from './common.js';
import { STYLE_INDEX_VERSION } from './version.js';

export const StyleDeclarationSchema = z.object({
  property: z.string().min(1),
  value: z.string(),
  important: z.boolean().default(false),
  line: z.number().int().positive(),
  col: z.number().int().positive(),
});
export type StyleDeclaration = z.infer<typeof StyleDeclarationSchema>;

export const StyleRuleSchema = z.object({
  file: PosixPathSchema,
  /** The selector exactly as written in the source file, normalized for lookup. */
  selector: z.string().min(1),
  /**
   * The selector the browser matches after CSS Modules rename classes. Absent
   * when it is identical to `selector`.
   */
  runtimeSelector: z.string().min(1).optional(),
  declarations: z.array(StyleDeclarationSchema).default([]),
  /** Enclosing conditional at-rules, outermost first, for example `@media (...)` */
  atRules: z.array(z.string()).default([]),
  /** True when the rule comes from a `*.module.css` file. */
  module: z.boolean().default(false),
  line: z.number().int().positive(),
  col: z.number().int().positive(),
  /** Stable ID for cross-referencing in impact graph. */
  id: z.string().min(1),
});
export type StyleRule = z.infer<typeof StyleRuleSchema>;

export const InlineStyleSchema = z.object({
  /** `file:line:col` of the JSX element, matching `data-snoop-src`. */
  src: z.string().min(1),
  file: PosixPathSchema,
  range: RangeSchema,
  /** EXTRACTED for an object literal, INFERRED for a spread or expression. */
  confidence: ConfidenceSchema,
});
export type InlineStyle = z.infer<typeof InlineStyleSchema>;

export const StyleErrorSchema = z.object({
  code: z.string().min(1),
  file: PosixPathSchema,
  message: z.string().min(1),
});
export type StyleError = z.infer<typeof StyleErrorSchema>;

/**
 * Static style knowledge served alongside the manifest. It is not part of the
 * manifest artifact: the browser CSSOM remains the source of truth for values,
 * and this index only supplies file/line provenance and tokens.
 */
export const StyleIndexSchema = z.object({
  version: z.literal(STYLE_INDEX_VERSION),
  tokens: z.record(z.string(), z.string()).default({}),
  rules: z.array(StyleRuleSchema).default([]),
  inlineStyles: z.array(InlineStyleSchema).default([]),
  /** True when the project uses Tailwind classes or a Tailwind config. */
  tailwind: z.boolean().default(false),
  errors: z.array(StyleErrorSchema).default([]),
});
export type StyleIndex = z.infer<typeof StyleIndexSchema>;

export function sortStyleIndex(index: StyleIndex): StyleIndex {
  return {
    ...index,
    tokens: Object.fromEntries(
      Object.entries(index.tokens).sort(([a], [b]) => compareStrings(a, b)),
    ),
    rules: [...index.rules].sort((a, b) => {
      const left = `${a.file}\u0000${String(a.line).padStart(8, '0')}\u0000${String(a.col).padStart(4, '0')}\u0000${a.selector}\u0000${a.runtimeSelector ?? ''}`;
      const right = `${b.file}\u0000${String(b.line).padStart(8, '0')}\u0000${String(b.col).padStart(4, '0')}\u0000${b.selector}\u0000${b.runtimeSelector ?? ''}`;
      return compareStrings(left, right);
    }),
    inlineStyles: [...index.inlineStyles].sort((a, b) => compareStrings(a.src, b.src)),
    errors: [...index.errors].sort((a, b) => {
      const left = `${a.file}\u0000${a.code}\u0000${a.message}`;
      const right = `${b.file}\u0000${b.code}\u0000${b.message}`;
      return compareStrings(left, right);
    }),
  };
}
