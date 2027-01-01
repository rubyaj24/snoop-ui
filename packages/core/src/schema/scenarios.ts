import { z } from 'zod';

import { findScenarioValueProblem, SCENARIO_LIMITS } from './scenario-limits.js';

export { SCENARIO_LIMITS };

/** A named set of prop overrides, applied on top of fixtures and story args. */
export const ScenarioSchema = z.strictObject({
  name: z.string().trim().min(1).max(SCENARIO_LIMITS.maxNameLength),
  overrides: z.record(z.string().min(1).max(200), z.json()).superRefine((overrides, context) => {
    const problem = findScenarioValueProblem(overrides);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  }),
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
