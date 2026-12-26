import { describe, expect, it } from 'vitest';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import { filterByStatus, routeStatus } from '../../src/client/explorer-filters.js';
import type { DiagnosticCounts } from '../../src/client/tree.js';
import type { RouteResult } from '../../src/client/types.js';

const node = (id: string) => ({ id, name: id }) as unknown as ComponentNode;
const nodes = [node('a'), node('b'), node('c')];
const counts = new Map([
  ['a', { total: 2 } as DiagnosticCounts],
  ['b', { total: 0 } as DiagnosticCounts],
]);
const dead = new Set(['c']);

describe('explorer status filters', () => {
  it('returns every node for all', () => {
    expect(filterByStatus(nodes, 'all', counts, dead).map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });
  it('keeps nodes with issues', () => {
    expect(filterByStatus(nodes, 'issues', counts, dead).map((n) => n.id)).toEqual(['a']);
  });
  it('keeps unused (dead) nodes', () => {
    expect(filterByStatus(nodes, 'unused', counts, dead).map((n) => n.id)).toEqual(['c']);
  });
});

describe('routeStatus', () => {
  const results = new Map<string, RouteResult>([
    ['/a', { elementCount: 3, diagnostics: [], visitedAt: 0 }],
    ['/b', { elementCount: 3, diagnostics: [{}, {}] as never, visitedAt: 0 }],
  ]);
  it('reports not swept, clear and issue counts', () => {
    expect(routeStatus('/x', results).label).toBe('Not swept');
    expect(routeStatus('/a', results).label).toBe('Clear');
    expect(routeStatus('/b', results)).toMatchObject({ label: '2 issues', hasIssues: true });
  });
});
