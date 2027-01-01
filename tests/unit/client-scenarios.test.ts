import { describe, expect, it } from 'vitest';
import { SCENARIO_LIMITS } from '@snoopui/core/schema/scenario-limits.js';
import { planControls } from '../../src/client/prop-controls-model.js';
import { applicableOverrides } from '../../src/client/prop-controls-model.js';
import {
  activeScenario,
  applyChange,
  MAX_NAME_LENGTH,
  renameProblem,
  skippedMessage,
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

describe('scenario limits', () => {
  it('uses the shared limits module', () => {
    expect(MAX_NAME_LENGTH).toBe(SCENARIO_LIMITS.maxNameLength);
    expect(
      canAddScenario(
        Array.from({ length: SCENARIO_LIMITS.maxScenarios }, (_, i) => ({
          name: `s${i}`,
          overrides: {},
        })),
      ),
    ).toBe(false);
  });
});

describe('rename problems', () => {
  it('flags blank and duplicate names', () => {
    expect(renameProblem([a, b], 'Liked', '  ')).toBe('Enter a name.');
    expect(renameProblem([a, b], 'Liked', 'Long text')).toMatch(/already exists/);
    expect(renameProblem([a, b], 'Liked', 'Liked')).toBeNull();
    expect(renameProblem([a, b], 'Liked', 'Fresh')).toBeNull();
  });
});

describe('replaying a change on a reloaded list (412)', () => {
  it('re-adds a save by name, with a default name when blank', () => {
    const result = applyChange([a], { kind: 'save', name: '', overrides: { x: 1 } });
    expect(result.ok && result.list.map((s) => s.name)).toEqual(['Long text', 'Scenario 2']);
  });

  it('renames and removes by name on the newer list', () => {
    const renamed = applyChange([b, a], { kind: 'rename', from: 'Liked', to: 'Mine' });
    expect(renamed.ok && renamed.list.map((s) => s.name)).toEqual(['Mine', 'Long text']);
    const removed = applyChange([a], { kind: 'remove', name: 'Liked' });
    expect(removed.ok && removed.list).toEqual([a]);
  });

  it('reports a rename whose target vanished or now collides', () => {
    expect(applyChange([a], { kind: 'rename', from: 'Liked', to: 'X' }).ok).toBe(false);
    expect(applyChange([a, b], { kind: 'rename', from: 'Liked', to: 'Long text' }).ok).toBe(false);
  });
});

describe('applying saved values to current controls', () => {
  const controls = planControls([
    { name: 'title', type: 'string', required: false },
    { name: 'count', type: 'number', required: false },
    { name: 'size', type: "'sm' | 'lg'", required: false },
    { name: 'items', type: 'string[]', required: false },
  ]);

  it('keeps fitting values and skips removed props or wrong types', () => {
    const { applied, skipped } = applicableOverrides(controls, {
      title: 'Hi',
      count: 'three',
      size: 'xl',
      items: { not: 'array' },
      gone: 1,
    });
    expect(applied).toEqual({ title: 'Hi' });
    expect(skipped.sort()).toEqual(['count', 'gone', 'items', 'size']);
    expect(applicableOverrides(controls, { count: 3, size: 'lg', items: ['a'] }).skipped).toEqual(
      [],
    );
  });

  it('words the message', () => {
    expect(skippedMessage(['a'])).toBe('1 value not applied: a (prop removed / wrong type)');
    expect(skippedMessage(['a', 'b'])).toBe(
      '2 values not applied: a, b (prop removed / wrong type)',
    );
  });
});
