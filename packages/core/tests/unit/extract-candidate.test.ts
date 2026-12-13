import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanProject } from '../../src/scanner/index.js';
import { createRulesEngine } from '../../src/rules/index.js';
import { ConfigSchema } from '../../src/schema/config.js';
import type { Diagnostic } from '../../src/schema/diagnostics.js';

const fixtures = resolve(process.cwd(), 'tests/fixtures/extract-candidate');
const CODE = 'component/extract-candidate';
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function scan(name: string, options: Parameters<typeof scanProject>[0] = {}) {
  const result = await scanProject({ cwd: resolve(fixtures, name), cache: false, ...options });
  return {
    ...result,
    findings: result.diagnostics.diagnostics.filter((diagnostic) => diagnostic.code === CODE),
  };
}

async function copyFixture(name: string): Promise<string> {
  const dir = await mkdtemp(resolve(tmpdir(), 'snoop-extract-'));
  temporary.push(dir);
  await cp(resolve(fixtures, name), dir, { recursive: true });
  return dir;
}

const kinds = (findings: Diagnostic[]) => findings.map((f) => f.fingerprint.split(':')[1]);

describe('component/extract-candidate', () => {
  it('flags a large block inside a page', async () => {
    const { findings } = await scan('large-page');
    expect(findings).toHaveLength(1);
    expect(kinds(findings)).toEqual(['large']);
    expect(findings[0]).toMatchObject({
      file: 'src/pages/Home.tsx',
      severity: 'info',
      confidence: 'EXTRACTED',
    });
    expect(findings[0]?.message).toContain('Consider extracting it into a component');
  });

  it('flags repeated markup once per extra occurrence', async () => {
    const { findings } = await scan('repeated');
    expect(kinds(findings)).toEqual(['repeated']);
    expect(findings[0]).toMatchObject({ file: 'src/B.tsx', confidence: 'INFERRED' });
    expect(findings[0]?.message).toContain('src/A.tsx');
  });

  it('flags hardcoded copy in a page', async () => {
    const { findings } = await scan('hardcoded-page');
    expect(kinds(findings)).toEqual(['hardcoded']);
    expect(findings[0]).toMatchObject({ file: 'src/pages/About.tsx', confidence: 'INFERRED' });
  });

  it('flags a large nested sub-block of a component', async () => {
    const { findings } = await scan('large-component');
    expect(kinds(findings)).toEqual(['large']);
    expect(findings[0]?.range.start.line).toBe(5);
  });

  it.each([
    'small-page',
    'small-component',
    'repeated-small',
    'map-loop',
    'componentized-page',
    'distinct',
  ])('stays quiet for %s', async (name) => {
    const { findings } = await scan(name);
    expect(findings).toEqual([]);
  });

  it('ignores test and stories files', async () => {
    const { findings, manifest } = await scan('ignored-files', { exclude: [] });
    expect(manifest.jsxBlocks).toEqual([]);
    expect(findings).toEqual([]);
  });

  it('records deterministic block structure in the manifest', async () => {
    const first = await scan('repeated');
    const second = await scan('repeated');
    expect(second.manifest.jsxBlocks).toEqual(first.manifest.jsxBlocks);
    const [a, b] = first.manifest.jsxBlocks.filter((block) => block.nodes === 7);
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(a?.hash).toBe(b?.hash);
    expect(a?.component).toBe('cmp:src/A.tsx#A');
  });

  it('keeps fingerprints stable when lines are inserted above', async () => {
    const dir = await copyFixture('large-page');
    const before = (await scan('large-page')).findings[0];
    const file = resolve(dir, 'src/pages/Home.tsx');
    await writeFile(file, `// one\n// two\n// three\n${await readFile(file, 'utf8')}`);
    const after = (await scanProject({ cwd: dir, cache: false })).diagnostics.diagnostics.find(
      (diagnostic) => diagnostic.code === CODE,
    );
    expect(after?.range.start.line).toBe((before?.range.start.line ?? 0) + 3);
    expect(after?.fingerprint).toBe(before?.fingerprint);
    expect(before?.fingerprint).not.toMatch(/:\d+:\d+$/);
  });

  it('honors thresholds from config', async () => {
    const { findings } = await scan('large-page', {
      extractCandidate: { minNodes: 200, minTextNodes: 200 },
    });
    expect(findings).toEqual([]);
  });

  it('is disabled by rule setting off and overrides', async () => {
    const { manifest, styles } = await scan('large-page');
    const config = ConfigSchema.parse({ rules: { [CODE]: 'off' } });
    expect(createRulesEngine({ manifest, styleIndex: styles, config }).diagnostics).toEqual([]);

    const enabled = ConfigSchema.parse({});
    const overridden = createRulesEngine(
      { manifest, styleIndex: styles, config: enabled },
      { [CODE]: 'warning' },
    ).diagnostics.filter((diagnostic) => diagnostic.code === CODE);
    expect(overridden.map((diagnostic) => diagnostic.severity)).toEqual(['warning']);
    expect(enabled.rules[CODE]).toBe('info');
  });

  it('reports a parse failure as a warning and still flags other files', async () => {
    const dir = await copyFixture('large-page');
    await writeFile(resolve(dir, 'src/Broken.tsx'), 'export function Broken() { return <div>; }');
    const result = await scanProject({ cwd: dir, cache: false });
    expect(result.manifest.errors.map((error) => error.file)).toContain('src/Broken.tsx');
    expect(result.diagnostics.diagnostics.some((diagnostic) => diagnostic.code === CODE)).toBe(
      true,
    );
  });
});
