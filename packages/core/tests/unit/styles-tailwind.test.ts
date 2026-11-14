import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { extractTailwindTheme } from '../../src/styles/tailwind.js';

const legacyDemo = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../examples/demo-legacy',
);
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('extractTailwindTheme', () => {
  it('reads project theme values through resolveConfig', async () => {
    const result = await extractTailwindTheme(legacyDemo);

    expect(result.found).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.tokens).toMatchObject({
      '--color-accent': '#2f6feb',
      '--color-canvas': '#f8f7f4',
      '--color-ink': '#1f2933',
      '--color-muted': '#667085',
      '--color-surface': '#ffffff',
    });
  });

  it('reports no Tailwind config without throwing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'snoop-tailwind-'));
    temporaryDirectories.push(directory);

    const result = await extractTailwindTheme(directory);

    expect(result).toEqual({ tokens: {}, found: false, errors: [] });
  });

  it('keeps scanning when the config cannot be resolved', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'snoop-tailwind-broken-'));
    temporaryDirectories.push(directory);

    // A config that requires a missing plugin cannot be loaded. This does not
    // depend on whether a hoisted `tailwindcss` happens to be resolvable from
    // the temp directory, so the failure path is exercised deterministically.
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      join(directory, 'tailwind.config.cjs'),
      "module.exports = { plugins: [require('snoop-missing-tailwind-plugin')] };\n",
      'utf8',
    );

    const result = await extractTailwindTheme(directory);

    expect(result.found).toBe(true);
    expect(result.tokens).toEqual({});
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.code).toBe('style/tailwind');
  });
});
