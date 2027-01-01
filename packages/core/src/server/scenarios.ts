import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { SCENARIO_LIMITS, ScenarioFileSchema, type Scenario } from '../schema/scenarios.js';

const SCENARIOS_DIR = join('.snoop', 'scenarios');

/**
 * A file name for a component id. Anything outside `[A-Za-z0-9._-]` becomes `_`
 * and a short hash of the original id keeps different ids apart, so no id can
 * reach outside the scenarios directory or collide with another.
 */
export function scenarioFileName(componentId: string): string {
  const readable = componentId
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+/, '')
    .slice(0, 80);
  const hash = createHash('sha256').update(componentId).digest('hex').slice(0, 10);
  return `${readable || 'component'}-${hash}.json`;
}

/** JSON with object keys sorted at every level, so equal input gives identical bytes. */
export function stableStringify(value: unknown): string {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function scenarioPath(root: string, componentId: string): string {
  const directory = resolve(root, SCENARIOS_DIR);
  const target = resolve(directory, scenarioFileName(componentId));
  if (!target.startsWith(`${directory}${sep}`)) {
    throw new Error('Scenario path escaped .snoop/scenarios');
  }
  return target;
}

/** Saved scenarios of one component. A missing or unreadable file means none. */
export async function readScenarios(root: string, componentId: string): Promise<Scenario[]> {
  try {
    const text = await readFile(scenarioPath(root, componentId), 'utf8');
    const parsed = ScenarioFileSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.componentId === componentId ? parsed.data.scenarios : [];
  } catch {
    return [];
  }
}

export type WriteScenariosResult =
  { ok: true; scenarios: Scenario[] } | { ok: false; status: 400 | 413; error: string };

/** Validates and writes the scenario list. An empty list removes the file. */
export async function writeScenarios(
  root: string,
  componentId: string,
  scenarios: unknown,
): Promise<WriteScenariosResult> {
  const parsed = ScenarioFileSchema.safeParse({ version: 1, componentId, scenarios });
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: `Invalid scenarios: ${parsed.error.issues[0]?.message ?? 'bad input'}`,
    };
  }
  if (parsed.data.scenarios.length === 0) {
    await deleteScenarios(root, componentId);
    return { ok: true, scenarios: [] };
  }
  const text = stableStringify(parsed.data);
  if (Buffer.byteLength(text) > SCENARIO_LIMITS.maxFileBytes) {
    return { ok: false, status: 413, error: 'Scenarios are too large to save for this component.' };
  }
  const target = scenarioPath(root, componentId);
  await mkdir(resolve(root, SCENARIOS_DIR), { recursive: true });
  const temporary = `${target}.tmp`;
  await writeFile(temporary, text, 'utf8');
  await rename(temporary, target);
  return { ok: true, scenarios: parsed.data.scenarios };
}

export async function deleteScenarios(root: string, componentId: string): Promise<void> {
  await rm(scenarioPath(root, componentId), { force: true });
}
