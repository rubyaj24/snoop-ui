import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanProject, writeManifest } from '../../src/scanner/index.js';

const temporaryDirectories: string[] = [];

async function createProject(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-scanner-'));
  temporaryDirectories.push(directory);

  await Promise.all(
    Object.entries(files).map(async ([path, contents]) => {
      const target = join(directory, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, contents, 'utf8');
    }),
  );

  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

const card = `import { type ReactNode } from 'react';

export interface CardProps {
  title: string;
  children?: ReactNode;
  tone?: 'neutral' | 'brand';
}

export function Card({ title, children, tone = 'neutral' }: CardProps) {
  return <article className={tone}>{title}{children}</article>;
}
`;

const app = `import { Card } from './components/Card';

export default function App() {
  return (
    <main>
      <Card title="Hello">world</Card>
    </main>
  );
}
`;

describe('scanProject', () => {
  it('warns about a tsconfig extends that does not resolve and still scans', async () => {
    const cwd = await createProject({
      'tsconfig.json': '{"extends":"@company/tsconfig","compilerOptions":{"jsx":"react-jsx"}}',
      'src/components/Card.tsx': card,
    });
    const { manifest } = await scanProject({ cwd, cache: false });
    expect(manifest.nodes.map((node) => node.name)).toContain('Card');
    expect(manifest.errors).toContainEqual({
      code: 'tsconfig/extends',
      file: 'tsconfig.json',
      message: expect.stringContaining('"extends": "@company/tsconfig" does not resolve'),
    });
  });

  it('discovers exported components, props, and JSX usage edges', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/components/Card.tsx': card,
    });

    const { manifest, stats } = await scanProject({ cwd });

    expect(stats).toMatchObject({
      files: 2,
      components: 2,
      edges: 1,
      errors: 0,
    });

    expect(manifest.nodes.map((node) => node.name)).toEqual(['App', 'Card']);
    expect(manifest.nodes[0]).toMatchObject({
      id: 'cmp:src/App.tsx#App',
      file: 'src/App.tsx',
      exportName: 'default',
    });
    expect(manifest.nodes[1]?.props).toEqual([
      { name: 'children', type: 'ReactNode', required: false },
      { name: 'title', type: 'string', required: true },
      {
        name: 'tone',
        type: "'neutral' | 'brand'",
        required: false,
        defaultValue: "'neutral'",
      },
    ]);
    expect(manifest.edges).toEqual([
      {
        from: 'cmp:src/App.tsx#App',
        to: 'cmp:src/components/Card.tsx#Card',
        relation: 'renders',
        confidence: 'EXTRACTED',
      },
    ]);
  });

  it('records every JSX call site of a component with file, line and column', async () => {
    const cwd = await createProject({
      'src/App.tsx': `import { Card } from './components/Card';

export default function App() {
  return (
    <main>
      <Card title="a" />
      <Card title="b" />
    </main>
  );
}
`,
      'src/components/Card.tsx': card,
    });

    const { manifest } = await scanProject({ cwd, cache: false });

    expect(manifest.usageSites).toEqual([
      {
        target: 'cmp:src/components/Card.tsx#Card',
        from: 'cmp:src/App.tsx#App',
        file: 'src/App.tsx',
        line: 6,
        col: 7,
        props: ['title'],
        spread: false,
      },
      {
        target: 'cmp:src/components/Card.tsx#Card',
        from: 'cmp:src/App.tsx#App',
        file: 'src/App.tsx',
        line: 7,
        col: 7,
        props: ['title'],
        spread: false,
      },
    ]);
  });

  it('emits an import edge for a single-component module without JSX evidence', async () => {
    const cwd = await createProject({
      'src/Card.tsx': card,
      'src/Widget.tsx': `import { Card } from './Card';

export function Widget() {
  return <div>{String(Card)}</div>;
}
`,
    });

    const { manifest } = await scanProject({ cwd });

    expect(manifest.edges).toEqual([
      {
        from: 'cmp:src/Widget.tsx#Widget',
        to: 'cmp:src/Card.tsx#Card',
        relation: 'imports',
        confidence: 'EXTRACTED',
      },
    ]);
  });

  it('keeps a per-file syntax error as a warning instead of failing the scan', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/components/Card.tsx': card,
      'src/Broken.tsx': `export function Broken() {
  return <div>;
}
`,
    });

    const { manifest, stats } = await scanProject({ cwd });

    expect(stats.components).toBe(2);
    expect(manifest.errors).toHaveLength(1);
    expect(manifest.errors[0]).toMatchObject({
      code: 'parse/syntax',
      file: 'src/Broken.tsx',
    });
    expect(manifest.errors[0]?.message).not.toContain(cwd);
  });

  it('reuses cached analyses by content hash', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/components/Card.tsx': card,
    });

    const first = await scanProject({ cwd });
    expect(first.stats.cachedFiles).toBe(0);

    const second = await scanProject({ cwd });
    expect(second.stats.cachedFiles).toBe(2);
    expect(second.manifest).toEqual(first.manifest);

    const disabled = await scanProject({ cwd, cache: false });
    expect(disabled.stats.cachedFiles).toBe(0);
  });

  it('re-parses only the changed file', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/components/Card.tsx': card,
    });

    await scanProject({ cwd });
    await writeFile(join(cwd, 'src/App.tsx'), app.replace('Hello', 'Updated'), 'utf8');

    const { stats } = await scanProject({ cwd });

    expect(stats.cachedFiles).toBe(1);
    expect(stats.parsedFiles).toBe(1);
  });

  it('is deterministic and only contains POSIX relative paths', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/components/Card.tsx': card,
    });

    const first = await scanProject({ cwd });
    const second = await scanProject({ cwd });

    expect(JSON.stringify(first.manifest)).toBe(JSON.stringify(second.manifest));
    expect(first.manifest.nodes.every((node) => !node.file.includes('\\'))).toBe(true);
    expect(first.manifest.nodes.every((node) => !node.file.startsWith('/'))).toBe(true);
  });

  it('writes the manifest and creates the output directory', async () => {
    const cwd = await createProject({ 'src/App.tsx': app });
    const { manifest } = await scanProject({ cwd });
    const outPath = join(cwd, '.snoop/nested/manifest.json');

    await writeManifest(outPath, manifest);

    const written = await readFile(outPath, 'utf8');
    expect(JSON.parse(written)).toEqual(manifest);
    expect(written.endsWith('\n')).toBe(true);
  });

  it('applies rule severities and off switches passed from config', async () => {
    const cwd = await createProject({
      'src/App.tsx': app,
      'src/app.css': ':root { --spacing-4: 16px; }\n.card { padding: 16px; }\n',
    });
    const codes = (result: Awaited<ReturnType<typeof scanProject>>, code: string) =>
      result.diagnostics.diagnostics.filter((d) => d.code === code);

    const base = await scanProject({ cwd, cache: false });
    expect(codes(base, 'token/hardcoded-match').length).toBeGreaterThan(0);

    const raised = await scanProject({
      cwd,
      cache: false,
      rules: { 'token/hardcoded-match': 'error' },
    });
    expect(codes(raised, 'token/hardcoded-match').every((d) => d.severity === 'error')).toBe(true);

    const off = await scanProject({
      cwd,
      cache: false,
      rules: { 'token/hardcoded-match': 'off' },
    });
    expect(codes(off, 'token/hardcoded-match')).toEqual([]);
  });
});
