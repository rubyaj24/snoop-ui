import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runScan } from '../src/cli/scan.js';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function project(config = ''): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'snoop-cli-scan-'));
  directories.push(cwd);
  await mkdir(join(cwd, 'src'), { recursive: true });
  await writeFile(join(cwd, 'package.json'), '{"name":"app","private":true}\n');
  await writeFile(join(cwd, 'src/a.css'), '.a { color: var(--missing); }\n');
  await writeFile(
    join(cwd, 'src/App.tsx'),
    "import './a.css';\nexport function App() { return <main>Hi</main>; }\n",
  );
  if (config) await writeFile(join(cwd, 'snoop.config.ts'), config);
  return cwd;
}

describe('snoop scan and the baseline', () => {
  it('counts new and known findings around --update-baseline', async () => {
    const cwd = await project();
    const first = await runScan({ cwd, cache: false });
    expect(first.newFindings).toBeGreaterThan(0);
    expect(first.knownFindings).toBe(0);

    const updated = await runScan({ cwd, cache: false, updateBaseline: true });
    expect(updated.baselinePath).toBe(join(cwd, '.snoop/baseline.json'));
    expect(updated.knownFindings).toBe(first.newFindings);

    const again = await runScan({ cwd, cache: false });
    expect(again).toMatchObject({ newFindings: 0, knownFindings: first.newFindings });

    await writeFile(join(cwd, 'src/b.css'), '.b { color: var(--also-missing); }\n');
    await writeFile(
      join(cwd, 'src/App.tsx'),
      "import './a.css';\nimport './b.css';\nexport function App() { return <main>Hi</main>; }\n",
    );
    expect((await runScan({ cwd, cache: false })).newFindings).toBe(1);
  });

  it('does not run with a baseline path outside .snoop/', async () => {
    const cwd = await project("export default { baseline: 'src/App.tsx' };\n");
    const source = await readFile(join(cwd, 'src/App.tsx'), 'utf8');
    await expect(runScan({ cwd, cache: false, updateBaseline: true })).rejects.toThrow();
    expect(await readFile(join(cwd, 'src/App.tsx'), 'utf8')).toBe(source);
  });
});
