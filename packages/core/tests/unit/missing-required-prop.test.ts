import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanProject } from '../../src/scanner/index.js';

const CODE = 'prop/missing-required';
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function findings(app: string) {
  const cwd = await mkdtemp(join(tmpdir(), 'snoop-missing-prop-'));
  directories.push(cwd);
  const files: Record<string, string> = {
    'src/Panel.tsx': `import type { ReactNode } from 'react';

export interface PanelProps {
  title: string;
  children: ReactNode;
  tone: 'neutral' | 'brand';
  footer?: string;
}

export function Panel({ title, children, tone = 'neutral', footer }: PanelProps) {
  return (
    <section data-tone={tone}>
      <h2>{title}</h2>
      {children}
      {footer}
    </section>
  );
}
`,
    'src/App.tsx': app,
  };
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(cwd, name)), { recursive: true });
    await writeFile(join(cwd, name), text);
  }
  const { diagnostics } = await scanProject({ cwd, cache: false });
  return diagnostics.diagnostics.filter((diagnostic) => diagnostic.code === CODE);
}

const app = (body: string) => `import { Panel } from './Panel';

export function App(props: Record<string, string>) {
  return (
    <main>
      ${body}
    </main>
  );
}
`;

describe('prop/missing-required', () => {
  it('reports a call that omits a required prop, at the call site', async () => {
    const result = await findings(app('<Panel>body</Panel>'));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      file: 'src/App.tsx',
      severity: 'warning',
      confidence: 'EXTRACTED',
      range: { start: { line: 6, col: 7 } },
    });
    expect(result[0]?.message).toBe('<Panel> is missing the required prop "title".');
  });

  it('accepts passed props, JSX children, defaults and optional props', async () => {
    expect(await findings(app('<Panel title="Hi">body</Panel>'))).toEqual([]);
  });

  it('reports children when the call has none', async () => {
    const result = await findings(app('<Panel title="Hi" />'));
    expect(result.map((d) => d.message)).toEqual([
      '<Panel> is missing the required prop "children".',
    ]);
  });

  it('skips a call that spreads props', async () => {
    expect(await findings(app('<Panel {...props}>body</Panel>'))).toEqual([]);
  });

  it('does not report CSS Module classes named after a component', async () => {
    // The previous implementation flagged `.Panel` in a CSS Module.
    const cwd = await mkdtemp(join(tmpdir(), 'snoop-missing-prop-css-'));
    directories.push(cwd);
    await mkdir(join(cwd, 'src'), { recursive: true });
    await writeFile(
      join(cwd, 'src/Panel.tsx'),
      `import styles from './Panel.module.css';
export function Panel({ title }: { title: string }) {
  return <section className={styles.Panel}>{title}</section>;
}
`,
    );
    await writeFile(join(cwd, 'src/Panel.module.css'), '.Panel { padding: 8px; }\n');
    const { diagnostics } = await scanProject({ cwd, cache: false });
    expect(diagnostics.diagnostics.filter((d) => d.code === CODE)).toEqual([]);
  });

  it('keeps fingerprints free of line numbers', async () => {
    const [first] = await findings(app('<Panel>body</Panel>'));
    const [moved] = await findings(app('\n\n\n      <Panel>body</Panel>'));
    expect(moved?.range.start.line).toBe((first?.range.start.line ?? 0) + 3);
    expect(moved?.fingerprint).toBe(first?.fingerprint);
  });
});
