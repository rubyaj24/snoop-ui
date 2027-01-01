/**
 * Limits for saved scenarios. A plain module with no dependencies, so the
 * dashboard can import the same numbers as the server.
 */
export const SCENARIO_LIMITS = {
  /** Scenarios kept per component. */
  maxScenarios: 30,
  /** Characters in a scenario name. */
  maxNameLength: 60,
  /** Bytes of one component's scenario file (and of a save request body). */
  maxFileBytes: 256 * 1024,
  /** Nesting levels allowed inside one scenario's overrides. */
  maxDepth: 20,
} as const;

/**
 * Walks a JSON value without recursion (deeply nested input must not overflow
 * the stack) and returns a plain-language problem, or undefined when it is fine.
 */
export function findScenarioValueProblem(value: unknown): string | undefined {
  const stack: Array<{ node: unknown; depth: number }> = [{ node: value, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: unknown; depth: number };
    if (node === null || typeof node !== 'object') continue;
    if (depth > SCENARIO_LIMITS.maxDepth) {
      return `values are nested more than ${SCENARIO_LIMITS.maxDepth} levels deep`;
    }
    if (Array.isArray(node)) {
      for (const item of node) stack.push({ node: item, depth: depth + 1 });
      continue;
    }
    for (const key of Object.keys(node)) {
      if (key === '__proto__') return 'the key "__proto__" is not allowed in overrides';
      stack.push({ node: (node as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
  return undefined;
}
