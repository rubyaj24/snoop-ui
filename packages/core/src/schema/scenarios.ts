import { z } from 'zod';

/** Hard limits for saved scenarios in `.snoop/scenarios/`. */
export const SCENARIO_LIMITS = {
  /** Scenarios kept per component. */
  maxScenarios: 30,
  /** Characters in a scenario name. */
  maxNameLength: 60,
  /** Bytes of one component's scenario file (and of a save request body). */
  maxFileBytes: 256 * 1024,
} as const;

/** A named set of prop overrides, applied on top of fixtures and story args. */
export const ScenarioSchema = z.strictObject({
  name: z.string().trim().min(1).max(SCENARIO_LIMITS.maxNameLength),
  overrides: z.record(z.string().min(1).max(200), z.json()),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/** `.snoop/scenarios/<safe-id>.json`. No timestamps: the same input gives the same bytes. */
export const ScenarioFileSchema = z.strictObject({
  version: z.literal(1),
  /** Manifest id of the component the scenarios belong to. */
  componentId: z.string().min(1).max(2048),
  scenarios: z
    .array(ScenarioSchema)
    .max(SCENARIO_LIMITS.maxScenarios)
    .refine(
      (list) => new Set(list.map((entry) => entry.name)).size === list.length,
      'scenario names must be unique',
    ),
});
export type ScenarioFile = z.infer<typeof ScenarioFileSchema>;
