import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findConfigFile, loadConfig } from '../../src/config.js';

const temporaryDirectories: string[] = [];

async function createProject() {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-config-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('loadConfig', () => {
  it('applies adapter defaults under the user config', async () => {
    const none = await createProject();
    expect((await loadConfig({ cwd: none, defaults: { include: ['**/*.tsx'] } })).include).toEqual([
      '**/*.tsx',
    ]);

    const some = await createProject();
    await writeFile(join(some, 'snoop.config.mjs'), "export default { tokens: ['--a'] };\n");
    const config = await loadConfig({ cwd: some, defaults: { include: ['**/*.tsx'] } });
    expect(config.include).toEqual(['**/*.tsx']);
    expect(config.tokens).toEqual(['--a']);

    const own = await createProject();
    await writeFile(join(own, 'snoop.config.mjs'), "export default { include: ['x/**'] };\n");
    expect((await loadConfig({ cwd: own, defaults: { include: ['**/*.tsx'] } })).include).toEqual([
      'x/**',
    ]);
  });

  it('returns defaults when no config exists', async () => {
    const cwd = await createProject();
    const config = await loadConfig({ cwd });

    expect(config.include).toEqual(['src/**/*.{jsx,tsx}']);
    expect(config.tolerance.px).toBe(1);
  });

  it('loads a TypeScript config and merges defaults', async () => {
    const cwd = await createProject();
    await writeFile(
      join(cwd, 'snoop.config.ts'),
      `export default {
  include: ['app/**/*.tsx'],
  tolerance: { px: 2 },
};
`,
      'utf8',
    );

    const config = await loadConfig({ cwd });

    expect(config.include).toEqual(['app/**/*.tsx']);
    expect(config.tolerance.px).toBe(2);
    expect(config.baseline).toBe('.snoop/baseline.json');
  });

  it('reports a missing explicitly requested config', async () => {
    const cwd = await createProject();

    await expect(loadConfig({ cwd, configFile: 'missing.config.ts' })).rejects.toThrow(
      'Snoop config not found',
    );
  });

  it('reports helpful validation errors', async () => {
    const cwd = await createProject();
    await writeFile(
      join(cwd, 'snoop.config.ts'),
      `export default { include: 'not-an-array' };\n`,
      'utf8',
    );

    await expect(loadConfig({ cwd })).rejects.toThrow(/Invalid Snoop config/);
    await expect(loadConfig({ cwd })).rejects.toThrow(/include/);
  });

  it('finds the expected config filename', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'snoop.config.mjs'), 'export default {};\n', 'utf8');

    await expect(findConfigFile({ cwd })).resolves.toBe(join(cwd, 'snoop.config.mjs'));
  });
});
