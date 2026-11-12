import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { parseCssModuleExports, snoop } from '@snoop-ui/adapter-vite/src/vite.js';
import type { StyleIndex } from '@snoop-ui/core/schema/styles.js';

const temporaryDirectories: string[] = [];
const workspaceRoot = resolve(import.meta.dirname, '../..');

async function createProject(): Promise<string> {
  const base = join(workspaceRoot, '.tmp');
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(join(base, 'snoop-css-'));
  temporaryDirectories.push(directory);
  await mkdir(join(directory, 'src'), { recursive: true });
  await writeFile(
    join(directory, 'src/App.tsx'),
    `import styles from './App.module.css';

export function App() {
  return <main className={styles.card}>Hello</main>;
}
`,
    'utf8',
  );
  await writeFile(
    join(directory, 'src/App.module.css'),
    `.card {
  padding: 16px;
}
`,
    'utf8',
  );
  await writeFile(
    join(directory, 'src/app.css'),
    `:root {
  --space-1: 4px;
}
`,
    'utf8',
  );
  return directory;
}

async function createClientDir(): Promise<string> {
  const directory = await mkdtemp(join(workspaceRoot, '.tmp', 'snoop-css-client-'));
  temporaryDirectories.push(directory);
  await writeFile(join(directory, 'index.html'), '<!doctype html><title>Snoop</title>', 'utf8');
  return directory;
}

async function waitForStyles(base: string): Promise<StyleIndex> {
  const deadline = Date.now() + 10_000;

  while (Date.now() < deadline) {
    const response = await fetch(`${base}/__snoop/styles`);
    const styles = (await response.json()) as StyleIndex;

    if (styles.rules.length > 0) {
      return styles;
    }

    await new Promise((done) => setTimeout(done, 25));
  }

  throw new Error('Timed out waiting for the style index');
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('parseCssModuleExports', () => {
  it('reads named class exports', () => {
    expect(
      parseCssModuleExports(
        'export const card = "_card_1uyz9_1";\nexport default {\n card: card\n};\n',
      ),
    ).toEqual({ card: '_card_1uyz9_1' });
  });

  it('reads quoted keys from the default export', () => {
    expect(
      parseCssModuleExports(
        'export default {\n\t"my-card": "_my-card_lk2md_1",\n\t"card-title": "_card-title_lk2md_2"\n};\n',
      ),
    ).toEqual({
      'my-card': '_my-card_lk2md_1',
      'card-title': '_card-title_lk2md_2',
    });
  });

  it('resolves default-export references to named exports', () => {
    expect(
      parseCssModuleExports(
        'export const card = "_card_1uyz9_1";\nexport default {\n\tcard: card\n};\n',
      ),
    ).toEqual({ card: '_card_1uyz9_1' });
  });

  it('returns nothing for code without class exports', () => {
    expect(parseCssModuleExports('console.log("plain module");\n')).toBeUndefined();
  });
});

describe('vite plugin style index', () => {
  it('serves CSS Modules with the generated runtime selector', async () => {
    const root = await createProject();
    const clientDir = await createClientDir();
    let server: ViteDevServer | undefined;

    try {
      server = await createServer({
        root,
        configFile: false,
        logLevel: 'silent',
        server: { host: '127.0.0.1', port: 0 },
        plugins: [snoop({ clientDir })],
      });

      await server.listen();

      const address = server.httpServer?.address() as AddressInfo;
      const styles = await waitForStyles(`http://127.0.0.1:${address.port}`);

      expect(styles.tokens).toEqual({ '--space-1': '4px' });

      const moduleRule = styles.rules.find((rule) => rule.file === 'src/App.module.css');
      expect(moduleRule).toMatchObject({
        selector: '.card',
        module: true,
      });
      expect(moduleRule?.runtimeSelector).toMatch(/^\._card_/);
      expect(moduleRule?.declarations).toEqual([
        { property: 'padding', value: '16px', important: false, line: 2, col: 3 },
      ]);

      const globalRule = styles.rules.find((rule) => rule.file === 'src/app.css');
      expect(globalRule?.runtimeSelector).toBeUndefined();
    } finally {
      await server?.close();
    }
  }, 30_000);
});
