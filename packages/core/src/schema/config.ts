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
  '**/*.story.{js,jsx,ts,tsx}',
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

/**
 * A wrapper component the canvas renders around the selected component, for
 * example `QueryClientProvider` or a theme provider. Providers nest in list
 * order: the first entry is the outermost wrapper.
 */
export const IsolationProviderSchema = z.object({
  /** Module specifier, resolved from the project root: `./src/test/providers` or a package name. */
  module: z.string().min(1),
  /** Export name. `default` selects the default export. */
  export: z.string().min(1).default('default'),
  /** Label shown in the dashboard. Defaults to the export name. Also used to match detected needs. */
  name: z.string().min(1).optional(),
  /** JSON-able props passed to the wrapper. */
  props: z.record(z.string(), z.json()).default({}),
});
export type IsolationProvider = z.output<typeof IsolationProviderSchema>;

/** Mock data for one prop: an inline JSON value, or an export from a module. */
export const IsolationFixtureSchema = z.union([
  z.object({ value: z.json() }),
  z.object({
    module: z.string().min(1),
    export: z.string().min(1).default('default'),
  }),
]);
export type IsolationFixture = z.output<typeof IsolationFixtureSchema>;

export const IsolationComponentSchema = z.object({
  /**
   * Which configured providers wrap this component: `all` (default), `none`,
   * or a list of provider names, kept in their configured order.
   */
  providers: z.union([z.enum(['all', 'none']), z.array(z.string().min(1))]).default('all'),
  /** Extra wrappers applied inside the configured ones, for this component only. */
  extraProviders: z.array(IsolationProviderSchema).default([]),
  /** Mock values keyed by prop name. Used as the default preview props. */
  fixtures: z.record(z.string(), IsolationFixtureSchema).default({}),
});
export type IsolationComponent = z.output<typeof IsolationComponentSchema>;

export const IsolationSchema = z.object({
  /** Ordered wrappers applied to every isolated component. */
  providers: z.array(IsolationProviderSchema).default([]),
  /**
   * Per-component overrides. The key is a component id (`cmp:src/Card.tsx#Card`),
   * a `file#Name` pair (`src/Card.tsx#Card`), a file path, or a bare component name.
   * The most specific match wins, in that order.
   */
  components: z.record(z.string().min(1), IsolationComponentSchema).default({}),
});
export type IsolationConfig = z.output<typeof IsolationSchema>;

export const ConfigSchema = z.object({
  include: z.array(z.string()).default([...DEFAULT_INCLUDE]),
  exclude: z.array(z.string()).default([...DEFAULT_EXCLUDE]),
  tokens: z.array(z.string()).default([]),
  /** Wrappers and mock data for the isolated component canvas. */
  isolation: IsolationSchema.default({ providers: [], components: {} }),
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
  /**
   * Reserved for source write-back (roadmap 0.7). Opt-in: the Edits panel can
   * only apply edits to source when this is `true`. Not read yet.
   */
  writeback: z.boolean().default(false),
});
export type SnoopConfig = z.input<typeof ConfigSchema>;
export type ResolvedConfig = z.output<typeof ConfigSchema>;
