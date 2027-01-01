import { describe, expect, it } from 'vitest';
import {
  CANVAS_ISOLATION_RUNTIME_SOURCE,
  buildCanvasIsolationPlan,
  canvasPlanModules,
  type CanvasIsolationPlan,
} from '../../src/server/canvas-isolation.js';
import type { ComponentIsolation } from '../../src/server/isolation.js';

function isolation(overrides: Partial<ComponentIsolation> = {}): ComponentIsolation {
  return { status: 'supported', providers: [], needs: [], fixtures: {}, ...overrides };
}

// A tiny React stand-in: elements are plain objects, so nesting order is visible.
const React = {
  createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({
    type,
    props,
    children,
  }),
};

const runtime = new Function(
  `${CANVAS_ISOLATION_RUNTIME_SOURCE}; return { snoopApplyIsolation };`,
)() as {
  snoopApplyIsolation: (
    react: typeof React,
    plan: CanvasIsolationPlan | undefined,
    component: unknown,
    defaults: Record<string, unknown>,
    load: (specifier: string) => unknown,
    overrides?: Record<string, unknown>,
    storyArgs?: Record<string, unknown>,
  ) => Promise<{
    element: { type: unknown; props: unknown; children: unknown[] };
    props: Record<string, unknown>;
    sources: Record<string, string>;
    applied: string[];
    errors: { kind: string; name: string; message: string }[];
  }>;
};

describe('buildCanvasIsolationPlan', () => {
  it('returns nothing when there is nothing to apply', () => {
    expect(buildCanvasIsolationPlan(undefined)).toBeUndefined();
    expect(buildCanvasIsolationPlan(isolation())).toBeUndefined();
  });

  it('keeps provider order and normalizes fixtures', () => {
    const plan = buildCanvasIsolationPlan(
      isolation({
        providers: [
          { module: './a', export: 'A', name: 'A', props: { x: 1 } },
          { module: './b', export: 'default', name: 'b', props: {} },
        ],
        fixtures: { user: { value: { id: 1 } }, items: { module: './data', export: 'items' } },
      }),
    );
    expect(plan?.providers.map((p) => p.name)).toEqual(['A', 'b']);
    expect(plan?.fixtures).toEqual({
      items: { module: './data', export: 'items' },
      user: { value: { id: 1 } },
    });
    expect(canvasPlanModules(plan)).toEqual(['./a', './b', './data']);
  });
});

describe('canvas isolation runtime', () => {
  const Component = () => null;
  const Outer = () => null;
  const Inner = () => null;
  const plan: CanvasIsolationPlan = {
    providers: [
      { name: 'Outer', module: './p', export: 'Outer', props: { a: 1 } },
      { name: 'Inner', module: './p', export: 'Inner', props: {} },
    ],
    fixtures: { label: { value: 'fixture' }, count: { module: './d', export: 'count' } },
  };
  const modules: Record<string, unknown> = { './p': { Outer, Inner }, './d': { count: 3 } };
  const load = (specifier: string) => modules[specifier];

  it('nests wrappers in configured order and lets overrides win over fixtures', async () => {
    const result = await runtime.snoopApplyIsolation(React, plan, Component, {}, load, {
      label: 'override',
    });
    expect(result.applied).toEqual(['Outer', 'Inner']);
    expect(result.errors).toEqual([]);
    expect(result.props).toEqual({ label: 'override', count: 3 });
    expect(result.element.type).toBe(Outer);
    expect(result.element.props).toEqual({ a: 1 });
    const inner = result.element.children[0] as { type: unknown; children: { type: unknown }[] };
    expect(inner.type).toBe(Inner);
    expect(inner.children[0]?.type).toBe(Component);
  });

  it('layers defaults < fixtures < overrides', async () => {
    const result = await runtime.snoopApplyIsolation(
      React,
      plan,
      Component,
      { label: 'placeholder', count: 0, extra: 'default' },
      load,
      { count: 9 },
    );
    expect(result.props).toEqual({ label: 'fixture', count: 9, extra: 'default' });
  });

  it('layers defaults < fixtures < story args < overrides and reports each source', async () => {
    const result = await runtime.snoopApplyIsolation(
      React,
      plan,
      Component,
      { label: 'placeholder', count: 0, extra: 'default', tone: 'default' },
      load,
      { count: 9 },
      { label: 'story', count: 5, tone: 'story' },
    );
    expect(result.props).toEqual({ label: 'story', count: 9, extra: 'default', tone: 'story' });
    expect(result.sources).toEqual({
      label: 'story',
      count: 'override',
      extra: 'default',
      tone: 'story',
    });
  });

  it('lets story args beat an explicit props= URL value of the same name', async () => {
    // The canvas passes the parsed `props=` URL value as `defaults`.
    const urlProps = { label: 'from-url', size: 'lg' };
    const result = await runtime.snoopApplyIsolation(
      React,
      undefined,
      Component,
      urlProps,
      load,
      {},
      { label: 'from-story' },
    );
    expect(result.props).toEqual({ label: 'from-story', size: 'lg' });
    expect(result.sources).toEqual({ label: 'story', size: 'default' });
  });

  it('keeps story args for props the overrides do not touch', async () => {
    const result = await runtime.snoopApplyIsolation(
      React,
      undefined,
      Component,
      {},
      load,
      { a: 1 },
      { a: 0, b: 2 },
    );
    expect(result.props).toEqual({ a: 1, b: 2 });
  });

  it('skips and reports a wrapper or fixture that cannot load', async () => {
    const result = await runtime.snoopApplyIsolation(React, plan, Component, {}, (specifier) => {
      if (specifier === './p') return { Inner };
      throw new Error('nope');
    });
    expect(result.applied).toEqual(['Inner']);
    expect(result.errors.map((e) => `${e.kind}:${e.name}`)).toEqual([
      'provider:Outer',
      'fixture:count',
    ]);
    expect(result.element.type).toBe(Inner);
    expect(result.props).toEqual({ label: 'fixture' });
  });

  it('renders the bare component without a plan', async () => {
    const result = await runtime.snoopApplyIsolation(React, undefined, Component, { a: 1 }, load);
    expect(result.element.type).toBe(Component);
    expect(result.applied).toEqual([]);
  });
});
