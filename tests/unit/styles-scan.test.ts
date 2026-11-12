import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanStyles } from '../../src/styles/scan.js';

const temporaryDirectories: string[] = [];

async function createProject(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-styles-'));
  temporaryDirectories.push(directory);

  for (const [file, contents] of Object.entries(files)) {
    const absolute = join(directory, file);
    await mkdir(join(absolute, '..'), { recursive: true });
    await writeFile(absolute, contents, 'utf8');
  }

  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('scanStyles', () => {
  it('collects rules and tokens from source CSS', async () => {
    const cwd = await createProject({
      'src/app.css': `.card {
  padding: 8px;
}
`,
      'src/theme.css': `:root {
  --space-1: 4px;
}
`,
    });

    const styles = await scanStyles({ cwd });

    expect(styles.tokens).toEqual({ '--space-1': '4px' });
    expect(styles.rules.map((rule) => rule.selector)).toEqual(['.card', ':root']);
    expect(styles.errors).toEqual([]);
    expect(styles.tailwind).toBe(false);
  });

  it('reads extra token files outside the scanned source', async () => {
    const cwd = await createProject({
      'src/app.css': '.card { color: red; }\n',
      'tokens/tokens.css': ':root { --brand: #2f6feb; }\n',
    });

    const styles = await scanStyles({ cwd, tokenFiles: ['tokens/tokens.css'] });

    expect(styles.tokens).toEqual({ '--brand': '#2f6feb' });
    expect(styles.rules.map((rule) => rule.file)).toContain('tokens/tokens.css');
  });

  it('honors exclude patterns', async () => {
    const cwd = await createProject({
      'src/app.css': '.card { color: red; }\n',
      'ignored/skip.css': '.skip { color: blue; }\n',
    });

    const styles = await scanStyles({ cwd, exclude: ['ignored/**'] });

    expect(styles.rules.map((rule) => rule.file)).toEqual(['src/app.css']);
  });

  it('keeps going when one stylesheet cannot be parsed', async () => {
    const cwd = await createProject({
      'src/app.css': '.card { color: red; }\n',
      'src/broken.css': '.broken { color: red;\n',
    });

    const styles = await scanStyles({ cwd });

    expect(styles.rules.map((rule) => rule.file)).toEqual(['src/app.css']);
    expect(styles.errors).toHaveLength(1);
    expect(styles.errors[0]).toMatchObject({ code: 'style/parse', file: 'src/broken.css' });
  });

  it('carries inline style locations from the component scanner', async () => {
    const cwd = await createProject({ 'src/app.css': '.card { color: red; }\n' });

    const styles = await scanStyles({
      cwd,
      inlineStyles: [
        {
          src: 'src/Button.tsx:10:5',
          file: 'src/Button.tsx',
          range: { start: { line: 10, col: 5 }, end: { line: 10, col: 40 } },
          confidence: 'EXTRACTED',
        },
      ],
    });

    expect(styles.inlineStyles).toEqual([
      {
        src: 'src/Button.tsx:10:5',
        file: 'src/Button.tsx',
        range: { start: { line: 10, col: 5 }, end: { line: 10, col: 40 } },
        confidence: 'EXTRACTED',
      },
    ]);
  });
});
