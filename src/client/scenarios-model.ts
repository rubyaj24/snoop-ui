import type { Scenario } from '@snoopui/core/schema/scenarios.js';
import { SCENARIO_LIMITS } from '@snoopui/core/schema/scenario-limits.js';
import type { Overrides } from './prop-controls-model.js';

export type { Scenario };

// The limits live in a dependency-free module, so zod stays out of the bundle.
const MAX_SCENARIOS = SCENARIO_LIMITS.maxScenarios;
export const MAX_NAME_LENGTH = SCENARIO_LIMITS.maxNameLength;

/** Key-order independent JSON, so two override sets compare by value. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Overrides as they are stored: JSON only, `undefined` dropped. */
export function storable(overrides: Overrides): Record<string, unknown> {
  return JSON.parse(JSON.stringify(overrides)) as Record<string, unknown>;
}

export function sameOverrides(a: Overrides, b: Overrides): boolean {
  return canonical(storable(a)) === canonical(storable(b));
}

/** The scenario whose overrides equal the current ones, if any. */
export function activeScenario(list: readonly Scenario[], overrides: Overrides): string | null {
  return list.find((entry) => sameOverrides(entry.overrides, overrides))?.name ?? null;
}

/** A name that is not taken: `Scenario 2`, `Scenario 3`, ... */
export function defaultName(list: readonly Scenario[]): string {
  const taken = new Set(list.map((entry) => entry.name));
  for (let index = list.length + 1; ; index += 1) {
    const candidate = `Scenario ${index}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function cleanName(text: string): string {
  return text.trim().slice(0, MAX_NAME_LENGTH);
}

export function canAddScenario(list: readonly Scenario[]): boolean {
  return list.length < MAX_SCENARIOS;
}

/** Saves `overrides` under `name`; an existing scenario with that name is replaced. */
export function withScenario(
  list: readonly Scenario[],
  name: string,
  overrides: Overrides,
): Scenario[] {
  const entry: Scenario = {
    name,
    overrides: storable(overrides) as Scenario['overrides'],
  };
  const exists = list.some((item) => item.name === name);
  return exists ? list.map((item) => (item.name === name ? entry : item)) : [...list, entry];
}

/** Renames a scenario. Returns null when the new name is empty or already used. */
export function renamedScenario(
  list: readonly Scenario[],
  from: string,
  to: string,
): Scenario[] | null {
  const name = cleanName(to);
  if (!name || (name !== from && list.some((item) => item.name === name))) return null;
  return list.map((item) => (item.name === from ? { ...item, name } : item));
}

export function withoutScenario(list: readonly Scenario[], name: string): Scenario[] {
  return list.filter((item) => item.name !== name);
}

/** Plain-language reason a rename is refused, or null when it is fine. */
export function renameProblem(list: readonly Scenario[], from: string, to: string): string | null {
  const name = cleanName(to);
  if (!name) return 'Enter a name.';
  if (name !== from && list.some((item) => item.name === name)) {
    return `A scenario named "${name}" already exists.`;
  }
  return null;
}

/** A change to the saved list (a blank save name gets a default), described by name so it can be replayed on a newer list. */
export type ScenarioChange =
  | { kind: 'save'; name: string; overrides: Overrides }
  | { kind: 'rename'; from: string; to: string }
  | { kind: 'remove'; name: string };

/**
 * Applies a change to a list. Returns the new list, or a plain-language
 * reason the change no longer applies (for example after a reload).
 */
export function applyChange(
  list: readonly Scenario[],
  change: ScenarioChange,
): { ok: true; list: Scenario[] } | { ok: false; error: string } {
  switch (change.kind) {
    case 'save': {
      const name = cleanName(change.name) || defaultName(list);
      const exists = list.some((item) => item.name === name);
      if (!exists && !canAddScenario(list)) {
        return { ok: false, error: `You can keep up to ${MAX_SCENARIOS} scenarios per component.` };
      }
      return { ok: true, list: withScenario(list, name, change.overrides) };
    }
    case 'rename': {
      if (!list.some((item) => item.name === change.from)) {
        return { ok: false, error: `"${change.from}" no longer exists.` };
      }
      const problem = renameProblem(list, change.from, change.to);
      const next = problem ? null : renamedScenario(list, change.from, change.to);
      return next ? { ok: true, list: next } : { ok: false, error: problem ?? 'Cannot rename.' };
    }
    case 'remove':
      return { ok: true, list: withoutScenario(list, change.name) };
  }
}

/** `name (2)`, `name (3)`, ... the first one not taken, kept within the name limit. */
export function freeCopyName(list: readonly Scenario[], name: string): string {
  const taken = new Set(list.map((item) => item.name));
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const candidate = `${name.slice(0, MAX_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Replaying a save on a list that changed underneath it: when the same name
 * now holds different overrides than the list the user saw, the newer scenario
 * is kept and the save goes under a free `name (2)` instead of overwriting it.
 */
export function replayedSave(
  seen: readonly Scenario[],
  fresh: readonly Scenario[],
  change: Extract<ScenarioChange, { kind: 'save' }>,
): { change: ScenarioChange; renamedFrom: string | null } {
  const name = cleanName(change.name);
  const now = fresh.find((item) => item.name === name);
  if (!name || !now || sameOverrides(now.overrides, change.overrides)) {
    return { change, renamedFrom: null };
  }
  const before = seen.find((item) => item.name === name);
  if (before && sameOverrides(before.overrides, now.overrides)) {
    return { change, renamedFrom: null };
  }
  return {
    change: { ...change, name: freeCopyName(fresh, name) },
    renamedFrom: name,
  };
}

/** Message for overrides skipped because the props changed since they were saved. */
export function skippedMessage(names: readonly string[]): string {
  return `${names.length} value${names.length === 1 ? '' : 's'} not applied: ${names.join(', ')} (prop removed / wrong type)`;
}
