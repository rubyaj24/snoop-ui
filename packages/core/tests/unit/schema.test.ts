import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { ConfigSchema } from '../../src/schema/config.js';
import { WriteJournalSchema } from '../../src/schema/edits.js';
import { ScenarioFileSchema } from '../../src/schema/scenarios.js';
import { DiagnosticsFileSchema, sortDiagnostics } from '../../src/schema/diagnostics.js';
import { ManifestSchema, sortManifest, type Manifest } from '../../src/schema/manifest.js';

const schemaDirectory = resolve(import.meta.dirname, '../../schemas');

describe('manifest schema', () => {
  it('applies deterministic defaults', () => {
    const manifest = ManifestSchema.parse({ version: 1 });

    expect(manifest).toEqual({
      version: 1,
      tokens: {},
      nodes: [],
      edges: [],
      errors: [],
      usageMap: {},
      usageSites: [],
      deadComponents: [],
      unusedExports: [],
      jsxBlocks: [],
      cascade: [],
      impactGraph: {
        tokenToRules: {},
        ruleToComponents: {},
        componentToTokens: {},
        circularTokens: [],
        unusedTokens: [],
      },
    });
  });

  it('rejects an unknown manifest version', () => {
    expect(() => ManifestSchema.parse({ version: 2 })).toThrow();
  });

  it('sorts nodes, edges, errors, and tokens deterministically', () => {
    const input: Manifest = {
      version: 1,
      tokens: { '--space-2': '8px', '--space-1': '4px' },
      nodes: [
        {
          id: 'cmp:src/Z.tsx#Z',
          kind: 'component',
          name: 'Z',
          file: 'src/Z.tsx',
          props: [],
        },
        {
          id: 'cmp:src/A.tsx#A',
          kind: 'component',
          name: 'A',
          file: 'src/A.tsx',
          props: [],
        },
      ],
      edges: [
        {
          from: 'cmp:src/Z.tsx#Z',
          to: 'cmp:src/A.tsx#A',
          relation: 'renders',
          confidence: 'EXTRACTED',
        },
      ],
      errors: [
        { code: 'parse/syntax', file: 'src/Z.tsx', message: 'Z failed' },
        { code: 'parse/syntax', file: 'src/A.tsx', message: 'A failed' },
      ],
      usageMap: {
        'cmp:src/A.tsx#A': ['cmp:src/B.tsx#B', 'cmp:src/C.tsx#C'],
        'cmp:src/Z.tsx#Z': ['cmp:src/A.tsx#A'],
      },
      usageSites: [
        {
          target: 'cmp:src/B.tsx#B',
          from: null,
          file: 'src/main.tsx',
          line: 9,
          col: 3,
          props: [],
          spread: false,
        },
        {
          target: 'cmp:src/A.tsx#A',
          from: 'cmp:src/Z.tsx#Z',
          file: 'src/Z.tsx',
          line: 4,
          col: 5,
          props: [],
          spread: false,
        },
        {
          target: 'cmp:src/A.tsx#A',
          from: null,
          file: 'src/Z.tsx',
          line: 2,
          col: 5,
          props: [],
          spread: false,
        },
      ],
      deadComponents: [
        { id: 'cmp:src/D.tsx#D', name: 'D', file: 'src/D.tsx', exportName: 'D' },
        { id: 'cmp:src/E.tsx#E', name: 'E', file: 'src/E.tsx', exportName: 'E' },
      ],
      unusedExports: [
        { file: 'src/barrel.ts', exportName: 'Button', reason: 'barrel-file' },
        { file: 'src/utils.ts', exportName: 'helper', reason: 'unused' },
      ],
      jsxBlocks: [],
      cascade: [],
      impactGraph: {
        tokenToRules: {},
        ruleToComponents: {},
        componentToTokens: {},
        circularTokens: [],
        unusedTokens: [],
      },
    };

    const sorted = sortManifest(input);

    expect(sorted.tokens).toEqual({ '--space-1': '4px', '--space-2': '8px' });
    expect(sorted.nodes.map((node) => node.name)).toEqual(['A', 'Z']);
    expect(sorted.errors.map((error) => error.file)).toEqual(['src/A.tsx', 'src/Z.tsx']);
    expect(sorted.usageMap).toEqual({
      'cmp:src/A.tsx#A': ['cmp:src/B.tsx#B', 'cmp:src/C.tsx#C'],
      'cmp:src/Z.tsx#Z': ['cmp:src/A.tsx#A'],
    });
    expect(sorted.usageSites.map((u) => `${u.target}@${u.file}:${u.line}`)).toEqual([
      'cmp:src/A.tsx#A@src/Z.tsx:2',
      'cmp:src/A.tsx#A@src/Z.tsx:4',
      'cmp:src/B.tsx#B@src/main.tsx:9',
    ]);
    expect(sorted.deadComponents.map((d) => d.name)).toEqual(['D', 'E']);
    expect(sorted.unusedExports.map((u) => u.exportName)).toEqual(['Button', 'helper']);
  });
});

describe('diagnostics schema', () => {
  it('round-trips a diagnostic and sorts by source position', () => {
    const file = DiagnosticsFileSchema.parse({
      version: 1,
      diagnostics: [
        {
          code: 'token/near-match',
          severity: 'warning',
          confidence: 'INFERRED',
          file: 'src/Card.module.css',
          range: { start: { line: 14, col: 3 }, end: { line: 14, col: 17 } },
          message: 'padding: 13px is close to --space-3 (12px).',
          fingerprint: 'token/near-match:src/Card.module.css:padding:13px',
        },
        {
          code: 'token/undefined-var',
          severity: 'warning',
          confidence: 'INFERRED',
          file: 'src/Card.module.css',
          range: { start: { line: 3, col: 3 }, end: { line: 3, col: 20 } },
          message: 'Unknown CSS variable --spce-3.',
          fingerprint: 'token/undefined-var:src/Card.module.css:--spce-3',
        },
      ],
    });

    const sorted = sortDiagnostics(file);
    expect(sorted.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'token/undefined-var',
      'token/near-match',
    ]);
  });
});

describe('config schema', () => {
  it('provides the documented defaults', () => {
    const config = ConfigSchema.parse({});

    expect(config.include).toEqual(['src/**/*.{jsx,tsx}']);
    expect(config.tolerance).toEqual({ px: 1 });
    expect(config.basePath).toBe('/ui');
    expect(config.appUrl).toBe('/');
    expect(config.baseline).toBe('.snoop/baseline.json');
  });

  it('defaults and validates the sweep settings', () => {
    expect(ConfigSchema.parse({}).sweep).toEqual({ routes: [], maxRoutes: 20, settleMs: 800 });
    expect(ConfigSchema.parse({ sweep: { routes: ['/a'] } }).sweep.routes).toEqual(['/a']);
    expect(() => ConfigSchema.parse({ sweep: { routes: ['a'] } })).toThrow();
    expect(() => ConfigSchema.parse({ sweep: { maxRoutes: 101 } })).toThrow();
    expect(() => ConfigSchema.parse({ sweep: { maxRoutes: 0 } })).toThrow();
    expect(() => ConfigSchema.parse({ sweep: { settleMs: 50 } })).toThrow();
    expect(() => ConfigSchema.parse({ sweep: { settleMs: 20000 } })).toThrow();
  });

  it('keeps source write-back off unless it is turned on', () => {
    expect(ConfigSchema.parse({}).writeback).toBe(false);
    expect(ConfigSchema.parse({ writeback: true }).writeback).toBe(true);
    expect(() => ConfigSchema.parse({ writeback: 'yes' })).toThrow();
  });

  it('rejects an invalid base path', () => {
    expect(() => ConfigSchema.parse({ basePath: 'ui' })).toThrow();
  });
});

describe('generated JSON schemas', () => {
  it('are reproducible from the zod contracts', async () => {
    const entries = [
      ['manifest.v1.json', ManifestSchema],
      ['diagnostics.v1.json', DiagnosticsFileSchema],
      ['config.v1.json', ConfigSchema],
      ['write-journal.v1.json', WriteJournalSchema],
      ['scenarios.v1.json', ScenarioFileSchema],
    ] as const;

    for (const [fileName, schema] of entries) {
      const committed = JSON.parse(await readFile(resolve(schemaDirectory, fileName), 'utf8'));
      const generated = z.toJSONSchema(schema, { target: 'draft-2020-12' });
      expect(committed).toEqual(generated);
    }
  });
});
