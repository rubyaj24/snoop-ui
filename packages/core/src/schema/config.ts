import { z } from 'zod';

export const RuleSettingSchema = z.enum(['off', 'info', 'warning', 'error']);
export type RuleSetting = z.infer<typeof RuleSettingSchema>;

export const DEFAULT_INCLUDE = ['src/**/*.{jsx,tsx}'] as const;
export const DEFAULT_EXCLUDE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/*.test.{js,jsx,ts,tsx}',
  '**/*.spec.{js,jsx,ts,tsx}',
  '**/*.stories.{js,jsx,ts,tsx}',
  // Snoop's own dev-only Next.js canvas route (snoop-canvas/page.snoop.tsx).
  '**/*.snoop.{jsx,tsx}',
] as const;

/** Route and page files. Matched against POSIX paths relative to the project root. */
export const DEFAULT_PAGE_GLOBS = [
  'pages/**',
  'src/pages/**',
  'routes/**',
  'src/routes/**',
  'app/**/{page,layout,template}.{js,jsx,ts,tsx}',
  'src/app/**/{page,layout,template}.{js,jsx,ts,tsx}',
  // Monorepo layouts: `apps/web/src/pages`, `packages/site/app/...`.
  '{apps,packages}/*/{pages,src/pages,routes,src/routes}/**',
  '{apps,packages}/*/{app,src/app}/**/{page,layout,template}.{js,jsx,ts,tsx}',
] as const;

export const ExtractCandidateSchema = z.object({
  /** Minimum JSX nodes for a block to count as large. */
  minNodes: z.number().int().positive().default(25),
  /** Minimum element nesting for a block to count as large. */
  minDepth: z.number().int().positive().default(4),
  /** Minimum JSX nodes for a block to count as repeated markup. */
  minRepeatNodes: z.number().int().positive().default(6),
  /** Number of structurally identical blocks needed to report repetition. */
  minRepeatCount: z.number().int().min(2).default(2),
  /** Hardcoded text nodes needed to flag page copy that is not componentized. */
  minTextNodes: z.number().int().positive().default(5),
  pageGlobs: z.array(z.string()).default([...DEFAULT_PAGE_GLOBS]),
});
export type ExtractCandidateConfig = z.output<typeof ExtractCandidateSchema>;

export const SweepSchema = z.object({
  /** Routes to measure in a sweep, for example `['/', '/pricing']`. */
  routes: z.array(z.string().startsWith('/')).default([]),
  /** Upper bound on routes measured in one sweep, including discovered links. */
  maxRoutes: z.number().int().positive().max(100).default(20),
  /** Milliseconds to wait for a route to settle before reading measurements. */
  settleMs: z.number().int().min(100).max(10000).default(800),
});
export type SweepConfig = z.output<typeof SweepSchema>;

export const ConfigSchema = z.object({
  include: z.array(z.string()).default([...DEFAULT_INCLUDE]),
  exclude: z.array(z.string()).default([...DEFAULT_EXCLUDE]),
  tokens: z.array(z.string()).default([]),
  /**
   * Reserved for isolated-preview providers (roadmap 0.7). Not read yet.
   */
  providers: z.string().optional(),
  tolerance: z
    .object({
      px: z.number().nonnegative(),
    })
    .default({ px: 1 }),
  /** Minimum non-overlapping gap between measured elements, in pixels. */
  layoutProximity: z
    .object({
      px: z.number().nonnegative(),
    })
    .default({ px: 10 }),
  extractCandidate: ExtractCandidateSchema.default({
    minNodes: 25,
    minDepth: 4,
    minRepeatNodes: 6,
    minRepeatCount: 2,
    minTextNodes: 5,
    pageGlobs: [...DEFAULT_PAGE_GLOBS],
  }),
  sweep: SweepSchema.default({ routes: [], maxRoutes: 20, settleMs: 800 }),
  /**
   * Baseline file of known diagnostic fingerprints. Must be a `.json` file
   * under `.snoop/`, the only directory Snoop writes to.
   */
  baseline: z
    .string()
    .refine(
      (value) => /^(?:\.\/)?\.snoop\/(?:[^/]+\/)*[^/]+\.json$/.test(value) && !value.includes('..'),
      {
        message: 'baseline must be a .json file under .snoop/, for example .snoop/baseline.json',
      },
    )
    .default('.snoop/baseline.json'),
  basePath: z.string().startsWith('/').default('/ui'),
  appUrl: z.string().default('/'),
  rules: z.record(z.string(), RuleSettingSchema).default({
    // 0.1 rules
    'token/hardcoded-match': 'warning',
    'token/near-match': 'info',
    'token/undefined-var': 'error',
    'layout/proximity': 'info',
    'style/redundant-rules': 'warning',
    // 0.3 rules (read-only, pulled from v1)
    'token/duplicate': 'warning',
    'token/overridden': 'warning',
    'selector/leak': 'info',
    'prop/missing-required': 'warning',
    'render/error': 'error',
    'console/error': 'error',
    'image/failed': 'warning',
    'layout/zero-size': 'warning',
    'layout/overflow': 'info',
    'a11y/contrast': 'warning',
    'a11y/axe': 'off',
    // 0.x read-only rule
    'component/extract-candidate': 'info',
  }),
  editor: z.string().optional(),
});
export type SnoopConfig = z.input<typeof ConfigSchema>;
export type ResolvedConfig = z.output<typeof ConfigSchema>;
