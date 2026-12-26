import { describe, expect, it } from 'vitest';
import { scanProject } from '../../src/scanner/index.js';
import { resolve } from 'node:path';

// Fixtures are located at packages/core/tests/fixtures/usage-map relative to package root
// Vitest runs from package root, so we can use process.cwd()
const fixturesDir = resolve(process.cwd(), 'tests/fixtures/usage-map');

describe('Usage Map and Dead Code Detection', () => {
  it('detects usage map (who renders what)', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'basic-renders'),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

    // ComponentA renders ComponentB and ComponentC
    expect(manifest.usageMap['cmp:src/ComponentB.tsx#ComponentB']).toContain(
      'cmp:src/ComponentA.tsx#ComponentA',
    );
    expect(manifest.usageMap['cmp:src/ComponentC.tsx#ComponentC']).toContain(
      'cmp:src/ComponentA.tsx#ComponentA',
    );

    // ComponentB renders ComponentD
    expect(manifest.usageMap['cmp:src/ComponentD.tsx#ComponentD']).toContain(
      'cmp:src/ComponentB.tsx#ComponentB',
    );

    // Transitive: ComponentA -> ComponentB -> ComponentD
    expect(manifest.usageMap['cmp:src/ComponentD.tsx#ComponentD']).toContain(
      'cmp:src/ComponentA.tsx#ComponentA',
    );

    // ComponentC is not rendered by anyone
    expect(manifest.usageMap['cmp:src/ComponentC.tsx#ComponentC']).toEqual([
      'cmp:src/ComponentA.tsx#ComponentA',
    ]);
  });

  it('detects dead components (exported but never rendered)', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'dead-components'),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

    // ComponentUnused is exported but never rendered
    const deadNames = manifest.deadComponents.map((d) => d.name);
    expect(deadNames).toContain('UnusedComponent');

    // UsedComponent is rendered, so it should not be dead
    expect(deadNames).not.toContain('UsedComponent');
  });

  it('detects unused exports in barrel files', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'unused-exports'),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

    // UnusedExport is re-exported in barrel but never imported
    const unusedNames = manifest.unusedExports.map((u) => u.exportName);
    expect(unusedNames).toContain('UnusedExport');

    // UsedExport is imported somewhere, so it should not be marked unused
    expect(unusedNames).not.toContain('UsedExport');
  });

  it('detects unused exports in non-barrel files', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'unused-exports-non-barrel'),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

    const unusedNames = manifest.unusedExports.map((u) => u.exportName);
    expect(unusedNames).toContain('UnusedHelper');
  });

  it('computes transitive renders correctly', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'transitive-renders'),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

    // A -> B -> C -> D
    // D should have A, B, C in its usageMap
    const dUsage = manifest.usageMap['cmp:src/ComponentD.tsx#ComponentD'] ?? [];
    expect(dUsage).toContain('cmp:src/ComponentA.tsx#ComponentA');
    expect(dUsage).toContain('cmp:src/ComponentB.tsx#ComponentB');
    expect(dUsage).toContain('cmp:src/ComponentC.tsx#ComponentC');
  });
});

describe('Usage map: re-exports, entry points, and dead code', () => {
  const scan = (name: string) =>
    scanProject({
      cwd: resolve(fixturesDir, name),
      cache: false,
      include: ['src/**/*.{js,jsx,ts,tsx}'],
    });

  it('terminates on a re-export cycle', async () => {
    const { manifest } = await scan('reexport-cycle');
    expect(manifest.usageMap['cmp:src/Used.tsx#Used']).toEqual(['cmp:src/App.tsx#App']);
  });

  it('follows aliased re-exports to the local component', async () => {
    const { manifest } = await scan('aliased-reexport');
    expect(manifest.usageMap['cmp:src/Button.tsx#Button']).toEqual(['cmp:src/App.tsx#App']);
    expect(manifest.usageMap['cmp:src/Card.tsx#Foo']).toEqual(['cmp:src/App.tsx#App']);
    expect(manifest.deadComponents.map((d) => d.name)).toEqual([]);
    expect(manifest.unusedExports).toEqual([]);
  });

  it('follows export * chains and reports only unimported components', async () => {
    const { manifest } = await scan('star-reexport');
    expect(manifest.usageMap['cmp:src/Button.tsx#Button']).toEqual(['cmp:src/App.tsx#App']);
    expect(manifest.unusedExports).toEqual([
      { file: 'src/Unused.tsx', exportName: 'Unused', reason: 're-export' },
    ]);
  });

  it('tracks namespace imports through a barrel', async () => {
    const { manifest } = await scan('namespace-import');
    expect(manifest.usageMap['cmp:src/Button.tsx#Button']).toEqual(['cmp:src/App.tsx#App']);
    expect(manifest.unusedExports).toEqual([
      { file: 'src/Badge.tsx', exportName: 'Badge', reason: 're-export' },
    ]);
  });

  it('counts a named import of a component that also has a default export', async () => {
    const { manifest } = await scan('default-and-named');
    expect(manifest.unusedExports).toEqual([]);
    expect(manifest.deadComponents).toEqual([]);
  });

  it('treats entry points and value references as used', async () => {
    const { manifest } = await scan('entry-points');
    // Only Orphan has no render, reference, or entry role.
    expect(manifest.deadComponents.map((d) => d.name)).toEqual(['Orphan']);
    const unused = manifest.unusedExports.map((u) => u.exportName);
    expect(unused).toEqual(['Orphan']);
  });

  it('does not count self-rendering as rendered', async () => {
    const { manifest } = await scan('self-render');
    expect(manifest.usageMap['cmp:src/Tree.tsx#Tree']).toBeUndefined();
    expect(manifest.deadComponents.map((d) => d.name)).toEqual(['Tree']);
  });

  it('keeps manifest output deterministic', async () => {
    const first = await scan('star-reexport');
    const second = await scan('star-reexport');
    expect(JSON.stringify(second.manifest)).toBe(JSON.stringify(first.manifest));
  });
});

describe('Import alias resolution', () => {
  const include = ['**/*.{js,jsx,ts,tsx}'];

  it('resolves tsconfig paths and baseUrl imports like relative imports', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'alias-paths'),
      cache: false,
      include,
    });
    const app = 'cmp:src/App.tsx#App';
    expect(manifest.usageMap['cmp:src/components/Card.tsx#Card']).toEqual([app]);
    expect(manifest.usageMap['cmp:src/components/Button.tsx#Button']).toEqual([app]);
    const dead = manifest.deadComponents.map((d) => d.name);
    expect(dead).not.toContain('Card');
    expect(dead).not.toContain('Button');
  });

  it('follows a relative extends chain', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'alias-extends'),
      cache: false,
      include,
    });
    expect(manifest.usageMap['cmp:lib/Panel.tsx#Panel']).toEqual(['cmp:lib/Shell.tsx#Shell']);
  });

  it('does not fail the scan on an invalid tsconfig', async () => {
    const { manifest } = await scanProject({
      cwd: resolve(fixturesDir, 'alias-invalid-tsconfig'),
      cache: false,
      include,
    });
    expect(manifest.errors).toEqual([]);
    expect(manifest.usageMap['cmp:src/Leaf.tsx#Leaf']).toEqual(['cmp:src/Root.tsx#Root']);
  });

  it('resolves the optional aliases map', async () => {
    const cwd = resolve(fixturesDir, 'alias-option');
    const { manifest } = await scanProject({
      cwd,
      cache: false,
      include,
      aliases: { '~ui': resolve(cwd, 'src') },
    });
    expect(manifest.usageMap['cmp:src/Icon.tsx#Icon']).toEqual(['cmp:src/Bar.tsx#Bar']);
  });
});
