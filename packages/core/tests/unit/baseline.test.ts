import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../../src/schema/config.js';
import { applyBaseline, createBaseline, type Diagnostic } from '../../src/schema/diagnostics.js';
import { loadBaseline, resolveBaselinePath, writeBaseline } from '../../src/scanner/baseline.js';
import { createScanService } from '../../src/server/service.js';

const directories: string[] = [];

async function project(files: Record<string, string> = {}): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'snoop-baseline-'));
  directories.push(cwd);
  for (const [name, text] of Object.entries(files)) {
    const path = join(cwd, name);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, text);
  }
  return cwd;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function diagnostic(fingerprint: string): Diagnostic {
  return {
    code: 'token/undefined-var',
    severity: 'error',
    confidence: 'EXTRACTED',
    file: 'src/a.css',
    range: { start: { line: 1, col: 1 }, end: { line: 1, col: 2 } },
    message: 'x',
    fingerprint,
  };
}
const file = (...fingerprints: string[]) => ({
  version: 1 as const,
  diagnostics: fingerprints.map(diagnostic),
});

describe('baseline', () => {
  it('hides known findings and keeps new ones', () => {
    const result = applyBaseline(file('a', 'b', 'c'), {
      version: 1,
      fingerprints: ['a', 'c', 'gone'],
    });
    expect(result.visible.map((d) => d.fingerprint)).toEqual(['b']);
    expect(result.baselinedCount).toBe(2);
  });

  it('builds unique, sorted fingerprints with no timestamp', () => {
    expect(createBaseline(file('b', 'a', 'b'))).toEqual({ version: 1, fingerprints: ['a', 'b'] });
  });

  it('only accepts .json files under .snoop/', () => {
    const cwd = '/repo';
    expect(resolveBaselinePath(cwd, '.snoop/baseline.json')).toBe('/repo/.snoop/baseline.json');
    expect(resolveBaselinePath(cwd, './.snoop/ci/known.json')).toBe('/repo/.snoop/ci/known.json');
    for (const bad of [
      '../outside.json',
      'src/Card.tsx',
      'baseline.json',
      '.snoop',
      '.snoop/../src/a.json',
      '/etc/baseline.json',
      '.snoop/baseline.txt',
    ]) {
      expect(resolveBaselinePath(cwd, bad), bad).toBeUndefined();
    }
  });

  it('rejects a baseline path outside .snoop/ in the config', () => {
    expect(ConfigSchema.safeParse({ baseline: 'src/Card.tsx' }).success).toBe(false);
    expect(ConfigSchema.safeParse({ baseline: '../x.json' }).success).toBe(false);
    expect(ConfigSchema.safeParse({ baseline: '.snoop/../x.json' }).success).toBe(false);
    expect(ConfigSchema.parse({}).baseline).toBe('.snoop/baseline.json');
    expect(ConfigSchema.parse({ baseline: '.snoop/team/known.json' }).baseline).toBe(
      '.snoop/team/known.json',
    );
  });

  it('refuses to write outside .snoop/ and leaves the target untouched', async () => {
    const cwd = await project({ 'src/Card.tsx': 'export const Card = 1;\n' });
    await expect(writeBaseline(cwd, file('a'), 'src/Card.tsx')).rejects.toThrow(/under \.snoop\//);
    await expect(writeBaseline(cwd, file('a'), '../outside.json')).rejects.toThrow(
      /under \.snoop\//,
    );
    expect(await readFile(join(cwd, 'src/Card.tsx'), 'utf8')).toBe('export const Card = 1;\n');
  });

  it('writes the same bytes for the same findings', async () => {
    const cwd = await project();
    const path = await writeBaseline(cwd, file('b', 'a'));
    const first = await readFile(path, 'utf8');
    await writeBaseline(cwd, file('a', 'b', 'a'));
    expect(await readFile(path, 'utf8')).toBe(first);
    expect(JSON.parse(first)).toEqual({ version: 1, fingerprints: ['a', 'b'] });
  });

  it('treats a missing file as empty and explains an invalid or disallowed one', async () => {
    const cwd = await project({ '.snoop/broken.json': '{not json' });
    expect(await loadBaseline(cwd)).toEqual({ baseline: { version: 1, fingerprints: [] } });
    const broken = await loadBaseline(cwd, '.snoop/broken.json');
    expect(broken.baseline.fingerprints).toEqual([]);
    expect(broken.problem).toMatch(/not a valid baseline/);
    expect((await loadBaseline(cwd, 'src/x.json')).problem).toMatch(/under \.snoop\//);
  });

  it('hides baselined findings in the scan service and reports the count', async () => {
    const cwd = await project({
      'package.json': '{"name":"app","private":true}\n',
      'src/a.css': '.a { color: var(--missing-one); }\n.b { color: var(--missing-two); }\n',
      'src/App.tsx': "import './a.css';\nexport function App() { return <main>Hi</main>; }\n",
    });
    const scan = async () => {
      const service = createScanService({ cwd, cache: false });
      await service.refresh();
      const snapshot = service.getSnapshot();
      service.dispose();
      return snapshot;
    };

    const before = await scan();
    const findings = before.diagnostics.diagnostics.filter((d) => d.code === 'token/undefined-var');
    expect(findings).toHaveLength(2);
    expect(before.baselinedCount).toBeUndefined();

    await writeBaseline(cwd, { version: 1, diagnostics: [findings[0]!] });
    const after = await scan();
    const visible = after.diagnostics.diagnostics.filter((d) => d.code === 'token/undefined-var');
    expect(visible.map((d) => d.fingerprint)).toEqual([findings[1]!.fingerprint]);
    expect(after.baselinedCount).toBe(1);
  });
});
