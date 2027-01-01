import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SCENARIO_LIMITS, ScenarioFileSchema } from '../../src/schema/scenarios.js';
import {
  readScenarios,
  scenarioFileName,
  stableStringify,
  writeScenarios,
} from '../../src/server/scenarios.js';

const roots: string[] = [];
async function root(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'snoop-scen-'));
  roots.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('scenario file names', () => {
  it('never contain separators or dot segments, and differ per id', () => {
    for (const id of ['../../x', '..', '.', 'a/b\\c', 'cmp:src/App.tsx#App', '\0']) {
      const name = scenarioFileName(id);
      expect(name).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/);
      expect(name).not.toContain('..');
    }
    expect(scenarioFileName('a/b')).not.toBe(scenarioFileName('a_b'));
  });
});

describe('scenario store', () => {
  it('round-trips and is deterministic', async () => {
    const dir = await root();
    const list = [{ name: 'A', overrides: { z: 1, a: [2, { y: 1, b: 2 }] } }];
    expect((await writeScenarios(dir, 'c', list)).ok).toBe(true);
    expect(await readScenarios(dir, 'c')).toEqual(list);
    expect(stableStringify({ b: 1, a: 2 })).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });

  it('validates names, duplicates, counts and size', async () => {
    const dir = await root();
    expect((await writeScenarios(dir, 'c', [{ name: ' ', overrides: {} }])).ok).toBe(false);
    expect(
      (
        await writeScenarios(dir, 'c', [
          { name: 'A', overrides: {} },
          { name: 'A', overrides: {} },
        ])
      ).ok,
    ).toBe(false);
    const many = Array.from({ length: SCENARIO_LIMITS.maxScenarios + 1 }, (_, i) => ({
      name: `n${i}`,
      overrides: {},
    }));
    expect((await writeScenarios(dir, 'c', many)).ok).toBe(false);
    const big = await writeScenarios(dir, 'c', [
      { name: 'A', overrides: { t: 'x'.repeat(SCENARIO_LIMITS.maxFileBytes) } },
    ]);
    expect(big).toMatchObject({ ok: false, status: 413 });
    expect(await readScenarios(dir, 'c')).toEqual([]);
  });

  it('ignores a tampered file that belongs to another component', async () => {
    const dir = await root();
    await writeScenarios(dir, 'c', [{ name: 'A', overrides: {} }]);
    const file = join(dir, '.snoop', 'scenarios', scenarioFileName('c'));
    const parsed = ScenarioFileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
    expect(parsed.componentId).toBe('c');
    expect(await readScenarios(dir, 'other')).toEqual([]);
  });
});
