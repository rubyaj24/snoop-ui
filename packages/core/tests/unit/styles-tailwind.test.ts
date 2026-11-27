import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
      '--color-accent': '#1e5fd8',
      '--color-canvas': '#f0eef5',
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

async function createTailwindProject(
  config: string,
  options: { defaultExportMap?: boolean; fakeModules?: boolean; throwResolveConfig?: boolean } = {},
): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-tailwind-fake-'));
  temporaryDirectories.push(directory);

  await writeFile(join(directory, 'package.json'), '{"type":"commonjs"}\n', 'utf8');
  await writeFile(join(directory, 'tailwind.config.cjs'), config, 'utf8');

  if (options.fakeModules) {
    const packageDir = join(directory, 'node_modules', 'tailwindcss');
    await mkdir(packageDir, { recursive: true });
    await writeFile(
      join(packageDir, 'package.json'),
      options.defaultExportMap
        ? '{"name":"tailwindcss","version":"3.4.0","type":"commonjs","exports":{"./resolveConfig.js":"./resolveConfig.js","./defaultConfig.js":"./defaultConfig.js"}}\n'
        : '{"name":"tailwindcss","version":"3.4.0","type":"commonjs"}\n',
      'utf8',
    );
    await writeFile(
      join(packageDir, 'resolveConfig.js'),
      options.throwResolveConfig
        ? "module.exports = () => { throw new Error('resolveConfig unavailable'); };\n"
        : 'module.exports = (config) => ({ theme: config.theme });\n',
      'utf8',
    );
    await writeFile(
      join(packageDir, 'defaultConfig.js'),
      `module.exports = {
  theme: {
    colors: { canvas: '#ffffff' },
    borderRadius: { DEFAULT: '2px' },
    fontFamily: { sans: ['system-ui'] },
  },
};
`,
      'utf8',
    );
  }

  return directory;
}

describe('extractTailwindTheme theme resolution', () => {
  it('keeps only values changed from the Tailwind default theme', async () => {
    const directory = await createTailwindProject(
      `module.exports = {
  theme: {
    colors: { brand: '#123456', canvas: '#ffffff' },
    borderRadius: { DEFAULT: '4px' },
    fontFamily: { sans: ['Inter', 'sans-serif'] },
  },
};
`,
      { fakeModules: true },
    );

    const result = await extractTailwindTheme(directory);

    expect(result).toEqual({
      found: true,
      errors: [],
      tokens: {
        '--color-brand': '#123456',
        '--radius': '4px',
        '--font-sans': 'Inter, sans-serif',
      },
    });
  });

  it('falls back to a theme extend when resolveConfig is blocked by exports', async () => {
    const directory = await createTailwindProject(
      `module.exports = {
  theme: {
    extend: {
      spacing: { gutter: '1.25rem' },
      fontWeight: { strong: 700 },
    },
  },
};
`,
      { fakeModules: true, defaultExportMap: true, throwResolveConfig: true },
    );

    const result = await extractTailwindTheme(directory);

    expect(result).toEqual({
      found: true,
      errors: [],
      tokens: {
        '--spacing-gutter': '1.25rem',
        '--font-weight-strong': '700',
      },
    });
  });

  it('reads extended theme values when resolveConfig cannot resolve the theme', async () => {
    const directory = await createTailwindProject(
      `module.exports = {
  theme: {
    extend: {
      colors: { brand: '#abcdef' },
      screens: { tablet: '640px' },
      lineHeight: { relaxed: 1.5 },
    },
  },
};
`,
      { fakeModules: true, throwResolveConfig: true },
    );

    const result = await extractTailwindTheme(directory);

    expect(result).toEqual({
      found: true,
      errors: [],
      tokens: {
        '--color-brand': '#abcdef',
        '--breakpoint-tablet': '640px',
        '--leading-relaxed': '1.5',
      },
    });
  });
});
