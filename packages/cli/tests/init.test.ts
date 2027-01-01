import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addCanvasRoute, initConfig, injectNextLayout } from '../src/cli/init.ts';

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
    expect(config).toContain('**/*.stories.{js,jsx,ts,tsx}');
    expect(config).toContain('**/*.story.{js,jsx,ts,tsx}');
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

describe('injectNextLayout', () => {
  const layout = `export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`;

  async function nextProject(layoutSource = layout): Promise<string> {
    const cwd = await createProject();
    await writeFile(join(cwd, 'package.json'), '{"dependencies":{"next":"16.0.0"}}', 'utf8');
    await mkdir(join(cwd, 'src/app'), { recursive: true });
    await writeFile(join(cwd, 'src/app/layout.tsx'), layoutSource, 'utf8');
    return cwd;
  }

  it('injects the dev-only script once and is a no-op on the second run', async () => {
    const cwd = await nextProject();
    const file = join(cwd, 'src/app/layout.tsx');

    expect((await injectNextLayout({ cwd })).status).toBe('injected');
    const first = await readFile(file, 'utf8');
    expect(first).toContain(
      `<body>{process.env.NODE_ENV === 'development' && <script type="module" src="/__snoop/agent.js" />}{children}</body>`,
    );

    expect((await injectNextLayout({ cwd })).status).toBe('already-present');
    expect(await readFile(file, 'utf8')).toBe(first);
  });

  it('leaves non-Next projects untouched', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'package.json'), '{"dependencies":{"react":"19.0.0"}}', 'utf8');
    await mkdir(join(cwd, 'app'), { recursive: true });
    await writeFile(join(cwd, 'app/layout.tsx'), layout, 'utf8');

    expect((await injectNextLayout({ cwd })).status).toBe('not-next');
    expect(await readFile(join(cwd, 'app/layout.tsx'), 'utf8')).toBe(layout);
  });

  it('asks for manual edits when no single body element exists', async () => {
    const cwd = await nextProject('export default function L() { return null; }\n');
    expect((await injectNextLayout({ cwd })).status).toBe('manual');
  });
});

describe('addCanvasRoute', () => {
  it('writes the dev-only canvas route once and never overwrites it', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'snoop-canvas-route-'));
    try {
      const first = await addCanvasRoute({ cwd, appDir: 'src/app' });
      expect(first).toEqual({
        status: 'created',
        path: join(cwd, 'src/app/snoop-canvas/page.snoop.tsx'),
      });
      const text = await readFile(first.path, 'utf8');
      expect(text.startsWith("'use client';")).toBe(true);
      expect(text).toContain("import SnoopCanvas from 'snoop-ui/next/canvas';");

      await writeFile(first.path, '// edited by the user\n');
      expect((await addCanvasRoute({ cwd, appDir: 'src/app' })).status).toBe('already-present');
      expect(await readFile(first.path, 'utf8')).toBe('// edited by the user\n');
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});

describe('injectNextLayout with a legacy absolute tag', () => {
  it('recognizes an existing absolute agent tag and leaves it unchanged', async () => {
    const cwd = await createProject();
    await writeFile(join(cwd, 'package.json'), '{"dependencies":{"next":"16.0.0"}}', 'utf8');
    await mkdir(join(cwd, 'app'), { recursive: true });
    const source = `<html><body><script type="module" src="http://127.0.0.1:4123/__snoop/agent.js" />{children}</body></html>`;
    await writeFile(join(cwd, 'app/layout.tsx'), source, 'utf8');

    expect((await injectNextLayout({ cwd })).status).toBe('already-present');
    expect(await readFile(join(cwd, 'app/layout.tsx'), 'utf8')).toBe(source);
  });
});
