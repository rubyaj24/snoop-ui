import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createImportResolver } from '../../src/scanner/resolve.js';
import { loadTsconfigPaths } from '../../src/scanner/tsconfig-paths.js';

const dirs: string[] = [];
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'snoop-tsconfig-'));
  dirs.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('loadTsconfigPaths', () => {
  it('merges an array extends, later entries winning', () => {
    const cwd = project({
      'a.json': '{"compilerOptions":{"baseUrl":"a","paths":{"@a/*":["x/*"]}}}',
      'b.json': '{"compilerOptions":{"baseUrl":"b","paths":{"@b/*":["y/*"]}}}',
      'tsconfig.json': '{"extends":["./a.json","./b"]}',
    });
    const result = loadTsconfigPaths(cwd);
    expect(result.baseUrl).toBe(resolve(cwd, 'b'));
    expect(result.paths).toEqual([{ pattern: '@b/*', targets: [resolve(cwd, 'b/y/*')] }]);
  });

  it('survives extends cycles', () => {
    const cwd = project({
      'tsconfig.json': '{"extends":"./other.json","compilerOptions":{"paths":{"@/*":["src/*"]}}}',
      'other.json': '{"extends":"./tsconfig.json"}',
    });
    expect(loadTsconfigPaths(cwd).paths).toEqual([
      { pattern: '@/*', targets: [resolve(cwd, 'src/*')] },
    ]);
  });

  it('falls back to jsconfig.json', () => {
    const cwd = project({ 'jsconfig.json': '{"compilerOptions":{"paths":{"@/*":["src/*"]}}}' });
    expect(loadTsconfigPaths(cwd).paths).toHaveLength(1);
  });

  it('follows package extends in node_modules (file and tsconfig field)', () => {
    const cwd = project({
      'node_modules/@cfg/base/tsconfig.json':
        '{"compilerOptions":{"paths":{"@p/*":["src/*"]},"baseUrl":"."}}',
      'node_modules/pkg-field/package.json': '{"tsconfig":"conf/ts.json"}',
      'node_modules/pkg-field/conf/ts.json': '{"compilerOptions":{"baseUrl":"."}}',
      'tsconfig.json': '{"extends":"@cfg/base/tsconfig.json"}',
      'sub/tsconfig.json': '{"extends":"pkg-field"}',
    });
    expect(loadTsconfigPaths(cwd).paths).toHaveLength(1);
    expect(loadTsconfigPaths(join(cwd, 'sub')).baseUrl).toBe(
      resolve(cwd, 'node_modules/pkg-field/conf'),
    );
  });

  it('ignores an unresolvable package extends without throwing', () => {
    const cwd = project({
      'tsconfig.json': '{"extends":"@missing/cfg","compilerOptions":{"paths":{"@/*":["s/*"]}}}',
    });
    const result = loadTsconfigPaths(cwd);
    expect(result.paths).toHaveLength(1);
    expect(result.unresolved).toEqual([
      { file: resolve(cwd, 'tsconfig.json'), extends: '@missing/cfg' },
    ]);
  });

  it('reports a relative extends that points at no file', () => {
    const cwd = project({
      'tsconfig.json': '{"extends":"./tsconfig.base.json"}',
    });
    expect(loadTsconfigPaths(cwd).unresolved).toEqual([
      { file: resolve(cwd, 'tsconfig.json'), extends: './tsconfig.base.json' },
    ]);
  });

  it('reports nothing when every extends resolves', () => {
    const cwd = project({
      'base.json': '{"compilerOptions":{"paths":{"@/*":["s/*"]}}}',
      'tsconfig.json': '{"extends":"./base.json"}',
    });
    expect(loadTsconfigPaths(cwd).unresolved).toEqual([]);
  });
});

describe('createImportResolver', () => {
  it('resolves #-prefixed aliases and strips only query/hash suffixes', () => {
    const cwd = project({
      'tsconfig.json': '{"compilerOptions":{"paths":{"#/*":["src/*"]}}}',
      'src/Card.tsx': 'export const Card = () => null;',
    });
    const resolver = createImportResolver(cwd, new Set(['src/Card.tsx']));
    expect(resolver('src/App.tsx', '#/Card')).toBe('src/Card.tsx');
    expect(resolver('src/App.tsx', '#/Card?raw')).toBe('src/Card.tsx');
    expect(resolver('src/App.tsx', './Card#hash')).toBe('src/Card.tsx');
  });
});
