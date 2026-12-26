import { describe, expect, it } from 'vitest';
import {
  buildClusters,
  buildUsageRows,
  buildUnusedExportRows,
  clusterFor,
  DEAD_REASON,
  filterRows,
  sortRows,
  unusedReasonText,
  isUsagePath,
  usageTotals,
  type UsageManifest,
} from '../../src/client/usage.js';

const node = (name: string) => ({
  id: `src/${name}.tsx#${name}`,
  name,
  file: `src/${name}.tsx`,
  exportName: name,
});
const id = (name: string) => node(name).id;

const manifest: UsageManifest = {
  nodes: ['App', 'Card', 'Button', 'Old'].map(node),
  edges: [
    { from: id('App'), to: id('Card'), relation: 'renders' },
    { from: id('App'), to: id('Button'), relation: 'renders' },
    { from: id('Card'), to: id('Button'), relation: 'renders' },
    { from: id('Card'), to: id('Button'), relation: 'imports' },
    { from: id('Old'), to: id('Old'), relation: 'renders' },
  ],
  usageMap: { [id('Card')]: [id('App')], [id('Button')]: [id('App'), id('Card')] },
  deadComponents: [{ id: id('Old') }],
  unusedExports: [{ file: 'src/Old.tsx', exportName: 'Old', reason: 'unused' }],
};

describe('usage helpers', () => {
  it('buckets usage frequency', () => {
    expect([0, 1, 2, 4, 5].map(clusterFor)).toEqual([
      'unused',
      'single',
      'shared',
      'shared',
      'hub',
    ]);
  });

  it('builds rows sorted by use, ignoring self renders', () => {
    const rows = buildUsageRows(manifest);
    expect(rows.map((r) => r.name)).toEqual(['Button', 'Card', 'App', 'Old']);
    const button = rows[0]!;
    expect(button.usedBy).toEqual([id('App'), id('Card')]);
    expect(button.cluster).toBe('shared');
    expect(button.transitiveUsers).toBe(2);
    const old = rows[3]!;
    expect(old.dead).toBe(true);
    expect(old.usedBy).toEqual([]);
    expect(old.unusedExport).toBe('unused');
    expect(rows[1]!.imports).toEqual([id('Button')]);
  });

  it('groups clusters in fixed order and keeps empty ones', () => {
    const clusters = buildClusters(buildUsageRows(manifest));
    expect(clusters.map((c) => [c.id, c.rows.length])).toEqual([
      ['hub', 0],
      ['shared', 1],
      ['single', 1],
      ['unused', 2],
    ]);
  });

  it('totals and tolerates old manifests', () => {
    expect(usageTotals(manifest)).toEqual({
      components: 4,
      dead: 1,
      unusedExports: 1,
      rendersEdges: 4,
      importsEdges: 1,
    });
    expect(buildUsageRows({ nodes: [node('A')], edges: [] })[0]!.cluster).toBe('unused');
  });

  it('detects the usage path', () => {
    expect(isUsagePath('/ui/usage', '/ui')).toBe(true);
    expect(isUsagePath('/ui/usage/', '/ui/')).toBe(true);
    expect(isUsagePath('/ui', '/ui')).toBe(false);
    expect(isUsagePath('/usage', '/')).toBe(true);
  });
});

describe('usage page helpers', () => {
  const withSites: UsageManifest = {
    ...manifest,
    usageSites: [
      { target: id('Button'), from: id('App'), file: 'src/App.tsx', line: 3, col: 5 },
      { target: id('Button'), from: id('Card'), file: 'src/Card.tsx', line: 9, col: 7 },
    ],
  };

  it('counts call sites per component', () => {
    const rows = buildUsageRows(withSites);
    expect(rows.find((r) => r.name === 'Button')!.callSites).toBe(2);
    expect(rows.find((r) => r.name === 'App')!.callSites).toBe(0);
  });

  it('filters by name or file, case-insensitively', () => {
    const rows = buildUsageRows(manifest);
    expect(filterRows(rows, ' CARD ').map((r) => r.name)).toEqual(['Card']);
    expect(filterRows(rows, 'src/old').map((r) => r.name)).toEqual(['Old']);
    expect(filterRows(rows, '')).toHaveLength(4);
  });

  it('sorts by name or users', () => {
    const rows = buildUsageRows(manifest);
    expect(sortRows(rows, 'name').map((r) => r.name)).toEqual(['App', 'Button', 'Card', 'Old']);
    expect(sortRows(rows, 'users')[0]!.name).toBe('Button');
  });

  it('maps unused export reasons to plain text and links components', () => {
    expect(unusedReasonText('barrel-file')).toMatch(/barrel/);
    expect(unusedReasonText('other')).toMatch(/No import or render/);
    expect(DEAD_REASON).toMatch(/no import or render found from any entry point/);
    const [item] = buildUnusedExportRows({
      ...manifest,
      unusedExports: [
        { file: 'src/Old.tsx', exportName: 'Old', reason: 're-export' },
        { file: 'src/x.ts', exportName: 'helper', reason: 'unused' },
      ],
    });
    expect(item!.componentId).toBe(id('Old'));
    expect(item!.reason).toMatch(/re-exported/);
    expect(
      buildUnusedExportRows({
        ...manifest,
        unusedExports: [{ file: 'src/x.ts', exportName: 'helper', reason: 'unused' }],
      })[0]!.componentId,
    ).toBeUndefined();
  });
});
