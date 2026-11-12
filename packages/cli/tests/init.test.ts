import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initConfig } from '@snoop-ui/cli/src/cli/init.js';

const temporaryDirectories: string[] = [];

async function createProject(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-init-'));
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

describe('initConfig', () => {
  it('creates snoop.config.ts without touching other files', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'package.json'), '{"name":"app"}\n', 'utf8');

    const result = await initConfig({ cwd });

    expect(result.path).toBe(join(cwd, 'snoop.config.ts'));
    const config = await readFile(result.path, 'utf8');
    expect(config).toContain("import { defineConfig } from 'snoop-ui';");
    expect(config).toContain('export default defineConfig({');
    expect(await readFile(join(cwd, 'package.json'), 'utf8')).toBe('{"name":"app"}\n');
  });

  it('refuses to overwrite an existing config by default', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'snoop.config.ts'), 'export default {};\n', 'utf8');

    await expect(initConfig({ cwd })).rejects.toThrow(/already exists.*--force/);
    expect(await readFile(join(cwd, 'snoop.config.ts'), 'utf8')).toBe('export default {};\n');
  });

  it('overwrites an existing config with --force', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'snoop.config.ts'), 'export default {};\n', 'utf8');

    const result = await initConfig({ cwd, force: true });

    expect(result.path).toBe(join(cwd, 'snoop.config.ts'));
    expect(await readFile(result.path, 'utf8')).toContain('defineConfig');
  });
});
