import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SCENARIO_LIMITS, ScenarioFileSchema } from '../../src/schema/scenarios.js';
import {
  MISSING_REVISION,
  deleteScenarios,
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

/** Saves against whatever revision is on disk now. */
async function write(dir: string, id: string, scenarios: unknown, moveAside = false) {
  const current = await readScenarios(dir, id);
  return writeScenarios(dir, id, scenarios, { ifMatch: current.revision, moveAside });
}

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
    expect((await write(dir, 'c', list)).ok).toBe(true);
    expect((await readScenarios(dir, 'c')).scenarios).toEqual(list);
    expect(stableStringify({ b: 1, a: 2 })).toBe('{\n  "a": 2,\n  "b": 1\n}\n');
  });

  it('validates names, duplicates, counts and size', async () => {
    const dir = await root();
    expect((await write(dir, 'c', [{ name: ' ', overrides: {} }])).ok).toBe(false);
    expect(
      (
        await write(dir, 'c', [
          { name: 'A', overrides: {} },
          { name: 'A', overrides: {} },
        ])
      ).ok,
    ).toBe(false);
    const many = Array.from({ length: SCENARIO_LIMITS.maxScenarios + 1 }, (_, i) => ({
      name: `n${i}`,
      overrides: {},
    }));
    expect((await write(dir, 'c', many)).ok).toBe(false);
    const big = await write(dir, 'c', [
      { name: 'A', overrides: { t: 'x'.repeat(SCENARIO_LIMITS.maxFileBytes) } },
    ]);
    expect(big).toMatchObject({ ok: false, status: 413 });
    expect((await readScenarios(dir, 'c')).status).toBe('missing');
  });

  it('ignores a tampered file that belongs to another component', async () => {
    const dir = await root();
    await write(dir, 'c', [{ name: 'A', overrides: {} }]);
    const file = join(dir, '.snoop', 'scenarios', scenarioFileName('c'));
    const parsed = ScenarioFileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
    expect(parsed.componentId).toBe('c');
    await writeFile(file, (await readFile(file, 'utf8')).replace('"c"', '"other"'));
    expect(await readScenarios(dir, 'c')).toMatchObject({
      status: 'unreadable',
      reason: 'it belongs to a different component',
    });
  });
});

describe('scenario store safety', () => {
  const file = (dir: string, id: string) => join(dir, '.snoop', 'scenarios', scenarioFileName(id));

  it('reports each kind of unreadable file and never treats it as empty', async () => {
    const dir = await root();
    await write(dir, 'c', [{ name: 'A', overrides: {} }]);
    const cases: Array<[string, RegExp]> = [
      ['{ "version": 1, "scenarios": [], }', /not valid JSON/],
      ['{ "version": 1, "compon', /not valid JSON/],
      ['{"version":2,"componentId":"c","scenarios":[]}', /newer version/],
      ['{"version":1,"componentId":"c","scenarios":"no"}', /scenarios format/],
    ];
    for (const [text, reason] of cases) {
      await writeFile(file(dir, 'c'), text);
      const read = await readScenarios(dir, 'c');
      expect(read.status).toBe('unreadable');
      expect(read.status === 'unreadable' && read.reason).toMatch(reason);
      const refused = await write(dir, 'c', [{ name: 'B', overrides: {} }]);
      expect(refused).toMatchObject({ ok: false, status: 409 });
      expect(await readFile(file(dir, 'c'), 'utf8')).toBe(text);
    }
  });

  it('moves an unreadable file aside without deleting it', async () => {
    const dir = await root();
    await write(dir, 'c', [{ name: 'A', overrides: {} }]);
    await writeFile(file(dir, 'c'), 'broken');
    expect((await write(dir, 'c', [{ name: 'B', overrides: {} }], true)).ok).toBe(true);
    await writeFile(file(dir, 'c'), 'broken again');
    expect((await write(dir, 'c', [{ name: 'C', overrides: {} }], true)).ok).toBe(true);
    const name = scenarioFileName('c');
    expect((await readdir(join(dir, '.snoop', 'scenarios'))).sort()).toEqual(
      [name, `${name}.invalid-1.json`, `${name}.invalid-2.json`].sort(),
    );
    expect(await readFile(`${file(dir, 'c')}.invalid-1.json`, 'utf8')).toBe('broken');
    expect(await readFile(`${file(dir, 'c')}.invalid-2.json`, 'utf8')).toBe('broken again');
  });

  it('refuses a stale or missing revision', async () => {
    const dir = await root();
    const list = [{ name: 'A', overrides: {} }];
    expect(await writeScenarios(dir, 'c', list)).toMatchObject({ ok: false, status: 428 });
    expect(await writeScenarios(dir, 'c', list, { ifMatch: 'abc' })).toMatchObject({
      ok: false,
      status: 412,
    });
    expect(await writeScenarios(dir, 'c', list, { ifMatch: MISSING_REVISION })).toMatchObject({
      ok: true,
    });
  });

  it('serialises parallel writes to one file and leaves no temp files', async () => {
    const dir = await root();
    for (let round = 0; round < 15; round += 1) {
      const revision = (await readScenarios(dir, 'c')).revision;
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          writeScenarios(
            dir,
            'c',
            [{ name: `n${round}-${i}`, overrides: { pad: 'x'.repeat(2000 * i) } }],
            {
              ifMatch: revision,
            },
          ),
        ),
      );
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok && result.status === 412)).toHaveLength(19);
      expect((await readScenarios(dir, 'c')).status).toBe('ok');
      expect(await readdir(join(dir, '.snoop', 'scenarios'))).toEqual([scenarioFileName('c')]);
    }
  });

  it('does not follow symlinks at temp names or at the target', async () => {
    const dir = await root();
    const outside = await root();
    const directory = join(dir, '.snoop', 'scenarios');
    await mkdir(directory, { recursive: true });
    const victim = join(outside, 'victim.txt');
    await writeFile(victim, 'untouched');
    const name = scenarioFileName('c');
    await symlink(victim, join(directory, `${name}.tmp`));
    await symlink(victim, join(directory, name));
    const read = await readScenarios(dir, 'c');
    expect(read.status).toBe('unreadable');
    expect(await write(dir, 'c', [{ name: 'A', overrides: {} }], true)).toMatchObject({ ok: true });
    expect(await readFile(victim, 'utf8')).toBe('untouched');
    const real = await realpath(directory);
    // Only the symlinks planted by the test may point outside; everything Snoop wrote stays inside.
    expect((await realpath(file(dir, 'c'))).startsWith(`${real}/`)).toBe(true);
    for (const entry of await readdir(directory)) {
      if (entry === `${name}.tmp` || entry === `${name}.invalid-1.json`) continue;
      expect((await realpath(join(directory, entry))).startsWith(`${real}/`)).toBe(true);
    }
    expect(await readdir(outside)).toEqual(['victim.txt']);
  });

  it('rejects __proto__ and deep nesting without throwing', async () => {
    const dir = await root();
    const proto = JSON.parse('{"a":{"__proto__":{"x":1}}}');
    expect(await write(dir, 'c', [{ name: 'A', overrides: proto }])).toMatchObject({
      ok: false,
      status: 400,
    });
    let nested: unknown = 1;
    for (let i = 0; i < 5000; i += 1) nested = [nested];
    expect(await write(dir, 'c', [{ name: 'A', overrides: { x: nested } }])).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it('deletes only an existing file, with the current revision', async () => {
    const dir = await root();
    expect(await deleteScenarios(dir, 'c', { ifMatch: MISSING_REVISION })).toEqual({
      ok: true,
      removed: false,
    });
    await write(dir, 'c', [{ name: 'A', overrides: {} }]);
    expect(await deleteScenarios(dir, 'c')).toMatchObject({ ok: false, status: 428 });
    expect(await deleteScenarios(dir, 'c', { ifMatch: 'stale' })).toMatchObject({
      ok: false,
      status: 412,
    });
    const { revision } = await readScenarios(dir, 'c');
    expect(await deleteScenarios(dir, 'c', { ifMatch: revision })).toEqual({
      ok: true,
      removed: true,
    });
  });

  it('keeps an unreadable file on delete unless it is moved aside', async () => {
    const dir = await root();
    await write(dir, 'c', [{ name: 'A', overrides: {} }]);
    const directory = join(dir, '.snoop', 'scenarios');
    const [file = ''] = await readdir(directory);
    const newer = JSON.stringify({ version: 2, componentId: 'c', scenarios: [] });
    await writeFile(join(directory, file), newer);
    const { revision } = await readScenarios(dir, 'c');
    expect(await deleteScenarios(dir, 'c', { ifMatch: revision })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await readFile(join(directory, file), 'utf8')).toBe(newer);
    expect(await deleteScenarios(dir, 'c', { ifMatch: revision, moveAside: true })).toEqual({
      ok: true,
      removed: true,
    });
    expect(await readFile(join(directory, `${file}.invalid-1.json`), 'utf8')).toBe(newer);
    expect((await readScenarios(dir, 'c')).status).toBe('missing');
  });

  it('refuses to write or delete through a symlinked scenarios directory', async () => {
    const dir = await root();
    const outside = await root();
    await mkdir(join(dir, '.snoop'), { recursive: true });
    await symlink(outside, join(dir, '.snoop', 'scenarios'));
    expect(await write(dir, 'c', [{ name: 'A', overrides: {} }])).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await readdir(outside)).toEqual([]);
  });
  async function tree(dir: string): Promise<string[]> {
    const out: string[] = [];
    for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
      const path = join(entry.parentPath, entry.name);
      out.push(entry.isFile() ? `${path}:${await readFile(path, 'utf8')}` : path);
    }
    return out.sort();
  }

  it('touches nothing outside .snoop when .snoop/scenarios is a symlink, on every path', async () => {
    const dir = await root();
    const outside = await root();
    await mkdir(join(dir, '.snoop'), { recursive: true });
    const name = scenarioFileName('c');
    await writeFile(join(outside, name), 'outside data');
    await writeFile(join(outside, 'other.txt'), 'other');
    await symlink(outside, join(dir, '.snoop', 'scenarios'));
    const before = await tree(outside);
    const read = await readScenarios(dir, 'c');
    expect(read).toMatchObject({ status: 'unreadable' });
    expect(read.status === 'unreadable' && read.reason).toContain('symbolic link');
    const options = { ifMatch: read.revision };
    const list = [{ name: 'A', overrides: {} }];
    expect(await writeScenarios(dir, 'c', list, options)).toMatchObject({ ok: false, status: 409 });
    expect(await writeScenarios(dir, 'c', list, { ...options, moveAside: true })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await writeScenarios(dir, 'c', [], { ...options, moveAside: true })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await deleteScenarios(dir, 'c', { ...options, moveAside: true })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await tree(outside)).toEqual(before);
  });

  it('touches nothing outside .snoop when .snoop itself is a symlink', async () => {
    const dir = await root();
    const outside = await root();
    await mkdir(join(outside, 'scenarios'));
    await writeFile(join(outside, 'scenarios', scenarioFileName('c')), 'outside data');
    await symlink(outside, join(dir, '.snoop'));
    const before = await tree(outside);
    const read = await readScenarios(dir, 'c');
    expect(read.status).toBe('unreadable');
    expect(
      await writeScenarios(dir, 'c', [{ name: 'A', overrides: {} }], {
        ifMatch: read.revision,
        moveAside: true,
      }),
    ).toMatchObject({ ok: false, status: 409 });
    expect(await tree(outside)).toEqual(before);
  });

  it('does not read through a symlinked target file', async () => {
    const dir = await root();
    const outside = await root();
    const directory = join(dir, '.snoop', 'scenarios');
    await mkdir(directory, { recursive: true });
    const valid = stableStringify({ version: 1, componentId: 'c', scenarios: [] });
    await writeFile(join(outside, 'real.json'), valid);
    await symlink(join(outside, 'real.json'), join(directory, scenarioFileName('c')));
    const read = await readScenarios(dir, 'c');
    expect(read.status).toBe('unreadable');
    expect(read.status === 'unreadable' && read.reason).toContain('symbolic link');
    expect(await readFile(join(outside, 'real.json'), 'utf8')).toBe(valid);
  });

  it('answers 409 with a clear message when a folder is at the target path', async () => {
    const dir = await root();
    await mkdir(file(dir, 'c'), { recursive: true });
    const read = await readScenarios(dir, 'c');
    expect(read.status).toBe('unreadable');
    const list = [{ name: 'A', overrides: {} }];
    const saved = await writeScenarios(dir, 'c', list, { ifMatch: read.revision, moveAside: true });
    expect(saved).toMatchObject({ ok: false, status: 409 });
    expect(!saved.ok && saved.error).toContain('is a folder');
    const removed = await deleteScenarios(dir, 'c', { ifMatch: read.revision, moveAside: true });
    expect(removed).toMatchObject({ ok: false, status: 409 });
  });

  it('refuses cleanly (412) when the unreadable file vanished before the save', async () => {
    const dir = await root();
    const directory = join(dir, '.snoop', 'scenarios');
    await mkdir(directory, { recursive: true });
    await writeFile(file(dir, 'c'), 'broken');
    const read = await readScenarios(dir, 'c');
    await rm(file(dir, 'c'));
    const result = await writeScenarios(dir, 'c', [{ name: 'A', overrides: {} }], {
      ifMatch: read.revision,
      moveAside: true,
    });
    // The revision no longer matches a missing file, so the save is refused cleanly.
    expect(result).toMatchObject({ ok: false, status: 412 });
  });
});
