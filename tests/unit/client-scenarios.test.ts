import { describe, expect, it } from 'vitest';
import {
  activeScenario,
  canAddScenario,
  cleanName,
  defaultName,
  renamedScenario,
  sameOverrides,
  withScenario,
  withoutScenario,
  type Scenario,
} from '../../src/client/scenarios-model.js';

const a: Scenario = { name: 'Long text', overrides: { title: 'x', liked: true } };
const b: Scenario = { name: 'Liked', overrides: { liked: true } };

describe('scenario model', () => {
  it('compares overrides by value, ignoring key order and undefined', () => {
    expect(sameOverrides({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameOverrides({ a: 1, u: undefined }, { a: 1 })).toBe(true);
    expect(sameOverrides({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('finds the active scenario', () => {
    expect(activeScenario([a, b], { liked: true })).toBe('Liked');
    expect(activeScenario([a, b], { liked: false })).toBeNull();
  });

  it('adds, replaces, renames and removes', () => {
    expect(withScenario([a], 'Liked', { liked: true })).toEqual([a, b]);
    expect(withScenario([a, b], 'Liked', { liked: false })[1]?.overrides).toEqual({ liked: false });
    expect(renamedScenario([a, b], 'Liked', ' Mine ')?.map((s) => s.name)).toEqual([
      'Long text',
      'Mine',
    ]);
    expect(renamedScenario([a, b], 'Liked', 'Long text')).toBeNull();
    expect(renamedScenario([a, b], 'Liked', '  ')).toBeNull();
    expect(withoutScenario([a, b], 'Liked')).toEqual([a]);
  });

  it('names and limits', () => {
    expect(defaultName([])).toBe('Scenario 1');
    expect(defaultName([{ name: 'Scenario 2', overrides: {} }])).toBe('Scenario 3');
    expect(cleanName(`  ${'x'.repeat(100)}  `)).toHaveLength(60);
    expect(
      canAddScenario(Array.from({ length: 30 }, (_, i) => ({ name: `${i}`, overrides: {} }))),
    ).toBe(false);
  });
});
