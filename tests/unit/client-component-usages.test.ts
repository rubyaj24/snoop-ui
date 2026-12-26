import { describe, expect, it } from 'vitest';
import { compareInstanceRects } from '@snoopui/core/runtime/protocol.js';
import {
  DEFAULT_PANELS,
  PANEL_STORAGE_KEY,
  buildCapabilityReport,
  callSitesFor,
  isActiveRoute,
  readPanels,
  renderedInstances,
  stepIndex,
  writePanels,
  type StorageLike,
} from '../../src/client/component-usages.js';

const nodes = [
  { id: 'cmp:a#App', name: 'App' },
  { id: 'cmp:c#Card', name: 'Card' },
];

describe('callSitesFor', () => {
  it('lists the call sites of one component in source order with the caller name', () => {
    const sites = [
      { target: 'cmp:c#Card', from: 'cmp:a#App', file: 'src/b.tsx', line: 2, col: 3 },
      { target: 'cmp:c#Card', from: null, file: 'src/a.tsx', line: 9, col: 1 },
      { target: 'cmp:a#App', from: null, file: 'src/main.tsx', line: 1, col: 1 },
      { target: 'cmp:c#Card', from: 'cmp:a#App', file: 'src/a.tsx', line: 4, col: 7 },
    ];
    expect(callSitesFor(sites, nodes, 'cmp:c#Card')).toEqual([
      { file: 'src/a.tsx', line: 4, col: 7, fromName: 'App' },
      { file: 'src/a.tsx', line: 9, col: 1, fromName: null },
      { file: 'src/b.tsx', line: 2, col: 3, fromName: 'App' },
    ]);
  });

  it('returns nothing when the manifest has no usage sites', () => {
    expect(callSitesFor(undefined, nodes, 'cmp:c#Card')).toEqual([]);
  });
});

describe('renderedInstances', () => {
  const rect = (x: number, y: number) => ({ x, y, width: 10, height: 10 });
  const elements = [
    { src: 'src/Card.tsx:5:3', rect: rect(0, 200) },
    { src: 'src/Card.tsx:6:5', rect: rect(0, 210) },
    { src: 'src/Card.tsx:5:3', rect: rect(0, 100) },
    { src: 'src/Other.tsx:5:3', rect: rect(0, 0) },
  ];

  it('returns the outermost tagged element of each instance in page order', () => {
    const found = renderedInstances(elements, (src) => src.startsWith('src/Card.tsx'));
    expect(found.map((e) => e.rect.y)).toEqual([100, 200]);
    expect(found.every((e) => e.src === 'src/Card.tsx:5:3')).toBe(true);
  });

  it('is empty when the component is not rendered', () => {
    expect(renderedInstances(elements, () => false)).toEqual([]);
  });
});

describe('stepIndex', () => {
  it('wraps in both directions and handles empty lists', () => {
    expect(stepIndex(-1, 3, 1)).toBe(0);
    expect(stepIndex(-1, 3, -1)).toBe(2);
    expect(stepIndex(2, 3, 1)).toBe(0);
    expect(stepIndex(0, 3, -1)).toBe(2);
    expect(stepIndex(0, 0, 1)).toBe(-1);
  });
});

describe('buildCapabilityReport', () => {
  it('explains what the Next.js adapter cannot do', () => {
    const report = buildCapabilityReport({
      capabilities: { framework: 'next', react: '19.1.0', testRunner: null },
      canvas: false,
      cssModules: true,
      tailwindInUse: false,
    });
    expect(report.facts).toContainEqual({ label: 'Framework', value: 'Next.js' });
    expect(report.facts).toContainEqual({ label: 'Tailwind', value: 'none' });
    const canvas = report.features.find((f) => f.name === 'Isolated canvas');
    expect(canvas).toEqual({
      name: 'Isolated canvas',
      available: false,
      reason: 'Not available with the Next.js adapter.',
    });
    expect(report.features.find((f) => f.name.startsWith('Accessibility'))?.available).toBe(false);
    expect(report.features.find((f) => f.name === 'Component tests')?.available).toBe(false);
  });

  it('marks features available for a Vite project with a runner and Tailwind', () => {
    const report = buildCapabilityReport({
      capabilities: { framework: 'vite', react: '19.0.0', tailwind: '4.1.0', testRunner: 'vitest' },
      canvas: true,
      cssModules: false,
      tailwindInUse: true,
    });
    expect(report.features.filter((f) => f.available).map((f) => f.name)).toEqual([
      'Isolated canvas',
      'App inspector',
      'Component tests',
      'Tailwind provenance',
    ]);
  });

  it('degrades to unknown when the session has no capabilities', () => {
    const report = buildCapabilityReport({
      capabilities: undefined,
      canvas: false,
      cssModules: false,
      tailwindInUse: false,
    });
    expect(report.facts[0]).toEqual({ label: 'Framework', value: 'Unknown' });
  });
});

describe('panel persistence', () => {
  function memory(initial?: string): StorageLike & { value: string | null } {
    const store = { value: initial ?? null } as StorageLike & { value: string | null };
    store.getItem = () => store.value;
    store.setItem = (_key, value) => {
      store.value = value;
    };
    return store;
  }

  it('round trips panel state', () => {
    const storage = memory();
    writePanels(storage, { explorer: false, inspector: true, drawer: true });
    expect(readPanels(storage)).toEqual({ explorer: false, inspector: true, drawer: true });
    expect(PANEL_STORAGE_KEY).toBe('snoop.panels.v1');
  });

  it('falls back to defaults for missing, corrupt, or partial data', () => {
    expect(readPanels(undefined)).toEqual(DEFAULT_PANELS);
    expect(readPanels(memory('{not json'))).toEqual(DEFAULT_PANELS);
    expect(readPanels(memory('[1]'))).toEqual(DEFAULT_PANELS);
    expect(readPanels(memory('{"explorer":false,"inspector":"x"}'))).toEqual({
      ...DEFAULT_PANELS,
      explorer: false,
    });
  });

  it('survives storage that throws', () => {
    const broken: StorageLike = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('quota');
      },
    };
    expect(readPanels(broken)).toEqual(DEFAULT_PANELS);
    expect(() => writePanels(broken, DEFAULT_PANELS)).not.toThrow();
  });
});

describe('isActiveRoute', () => {
  it('highlights a route only in app mode', () => {
    expect(isActiveRoute('inspector', '/a', '/a')).toBe(true);
    expect(isActiveRoute('canvas', '/a', '/a')).toBe(false);
    expect(isActiveRoute('inspector', '/a', undefined)).toBe(false);
  });
});

describe('ordering shared with the agent', () => {
  it('sorts call sites by code unit, not locale', () => {
    const sites = [
      { target: 'cmp:c#Card', from: null, file: 'src/a.tsx', line: 1, col: 1 },
      { target: 'cmp:c#Card', from: null, file: 'src/B.tsx', line: 1, col: 1 },
    ];
    expect(callSitesFor(sites, nodes, 'cmp:c#Card').map((site) => site.file)).toEqual([
      'src/B.tsx',
      'src/a.tsx',
    ]);
  });

  it('orders rendered instances with the comparator the agent uses', () => {
    const rects = [
      { x: 20, y: 5 },
      { x: 0, y: 10 },
      { x: 0, y: 5 },
    ];
    const elements = rects.map((rect) => ({
      src: 'src/a.tsx:1:1',
      rect: { ...rect, width: 1, height: 1 },
    }));
    const expected = [...rects].sort(compareInstanceRects);
    expect(
      renderedInstances(elements, () => true).map(({ rect }) => ({ x: rect.x, y: rect.y })),
    ).toEqual(expected);
    expect(expected).toEqual([
      { x: 0, y: 5 },
      { x: 20, y: 5 },
      { x: 0, y: 10 },
    ]);
  });
});
