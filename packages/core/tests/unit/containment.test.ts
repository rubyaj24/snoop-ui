import { describe, expect, it } from 'vitest';
import { buildContainmentIndex, parseSourceLocation } from '../../src/scanner/containment.js';
import type { Manifest } from '../../src/schema/manifest.js';

const manifest: Manifest = {
  version: 1,
  tokens: {},
  nodes: [
    {
      id: 'cmp:src/App.tsx#App',
      kind: 'component',
      name: 'App',
      file: 'src/App.tsx',
      props: [],
      loc: { start: { line: 3, col: 1 }, end: { line: 20, col: 2 } },
    },
    {
      id: 'cmp:src/App.tsx#Inner',
      kind: 'component',
      name: 'Inner',
      file: 'src/App.tsx',
      props: [],
      loc: { start: { line: 8, col: 3 }, end: { line: 12, col: 4 } },
    },
    {
      id: 'cmp:src/components/Card.tsx#Card',
      kind: 'component',
      name: 'Card',
      file: 'src/components/Card.tsx',
      props: [],
      loc: { start: { line: 5, col: 1 }, end: { line: 9, col: 2 } },
    },
    {
      id: 'cmp:src/legacy.tsx#NoLocation',
      kind: 'component',
      name: 'NoLocation',
      file: 'src/legacy.tsx',
      props: [],
    },
  ],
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
};

describe('parseSourceLocation', () => {
  it('parses the file:line:col format', () => {
    expect(parseSourceLocation('src/App.tsx:12:4')).toEqual({
      file: 'src/App.tsx',
      line: 12,
      col: 4,
    });
  });

  it('rejects malformed values', () => {
    expect(parseSourceLocation('src/App.tsx')).toBeUndefined();
    expect(parseSourceLocation('')).toBeUndefined();
  });
});

describe('buildContainmentIndex', () => {
  const index = buildContainmentIndex(manifest);

  it('resolves a source location to the component that contains it', () => {
    expect(index.resolve('src/App.tsx:5:5')).toBe('cmp:src/App.tsx#App');
    expect(index.resolve('src/components/Card.tsx:7:3')).toBe('cmp:src/components/Card.tsx#Card');
  });

  it('resolves to the innermost component', () => {
    expect(index.resolve('src/App.tsx:10:5')).toBe('cmp:src/App.tsx#Inner');
    expect(index.componentsFor('src/App.tsx:10:5')).toEqual([
      'cmp:src/App.tsx#Inner',
      'cmp:src/App.tsx#App',
    ]);
  });

  it('returns nothing for locations outside every component', () => {
    expect(index.resolve('src/App.tsx:40:1')).toBeUndefined();
    expect(index.resolve('src/other.tsx:1:1')).toBeUndefined();
    expect(index.resolve('not-a-location')).toBeUndefined();
  });

  it('checks whether a component contains a location', () => {
    expect(index.contains('cmp:src/App.tsx#Inner', 'src/App.tsx:9:1')).toBe(true);
    expect(index.contains('cmp:src/App.tsx#Inner', 'src/App.tsx:15:1')).toBe(false);
    expect(index.contains('cmp:src/App.tsx#NoLocation', 'src/legacy.tsx:1:1')).toBe(false);
  });
});
