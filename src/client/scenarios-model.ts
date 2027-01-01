import type { Scenario } from '@snoopui/core/schema/scenarios.js';
import type { Overrides } from './prop-controls-model.js';

export type { Scenario };

// Mirror SCENARIO_LIMITS in core. The client only imports types from core's
// zod schemas, so the values are repeated here to keep zod out of the bundle.
const MAX_SCENARIOS = 30;
const MAX_NAME_LENGTH = 60;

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
