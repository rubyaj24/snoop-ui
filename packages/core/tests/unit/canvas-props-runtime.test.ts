import { describe, expect, it, vi } from 'vitest';
import { CANVAS_PROPS_RUNTIME_SOURCE } from '../../src/server/canvas-isolation.js';
import {
  isCanvasPropsMessage,
  isJsonValue,
  parseCanvasEvent,
} from '../../src/runtime/canvas-protocol.js';

interface Posted {
  message: Record<string, unknown>;
  target: string;
}

/** Run the embedded canvas source against a fake window with a parent frame. */
function setup() {
  const parent = {
    postMessage: vi.fn((message: Record<string, unknown>, target: string) =>
      posted.push({ message, target }),
    ),
  };
  const posted: Posted[] = [];
  const listeners: ((event: { source: unknown; data: unknown }) => void)[] = [];
  const fakeWindow = {
    parent,
    location: { origin: 'http://canvas.test' },
    addEventListener: (_: string, listener: (typeof listeners)[number]) => listeners.push(listener),
    removeEventListener: (_: string, listener: (typeof listeners)[number]) => {
      listeners.splice(listeners.indexOf(listener), 1);
    },
  };
  const runtime = new Function(
    'window',
    `${CANVAS_PROPS_RUNTIME_SOURCE}; return { snoopPropsChannel, snoopReviveProps, snoopParsePropsMessage, snoopDescribe };`,
  )(fakeWindow) as {
    snoopPropsChannel: (
      id: string,
      onChange: (props: Record<string, unknown>) => void,
      waitMs: number,
      onError?: (cause: unknown) => void,
    ) => { ready: Promise<Record<string, unknown>>; dispose(): void };
    snoopReviveProps: (
      value: unknown,
      path: string,
      emit: (p: string, a: unknown[]) => void,
    ) => unknown;
    snoopParsePropsMessage: (data: unknown, id: string) => Record<string, unknown> | undefined;
    snoopDescribe: (value: unknown, depth: number) => unknown;
  };
  const send = (data: unknown, source: unknown = parent) => {
    for (const listener of [...listeners]) listener({ source, data });
  };
  return { runtime, posted, parent, listeners, send };
}

const message = (props: Record<string, unknown>, component = 'c') => ({
  source: 'snoop-dashboard',
  type: 'props',
  component,
  props,
});

describe('canvas props runtime', () => {
  it('announces props-ready, resolves with the first overrides, then reports later ones', async () => {
    const { runtime, posted, send } = setup();
    const changes: Record<string, unknown>[] = [];
    const channel = runtime.snoopPropsChannel('c', (next) => changes.push(next), 1000);
    expect(posted[0]?.message).toMatchObject({
      source: 'snoop-canvas',
      type: 'props-ready',
      component: 'c',
    });

    send(message({ label: 'Hi' }));
    expect(await channel.ready).toEqual({ label: 'Hi' });
    expect(changes).toEqual([]);

    send(message({ label: 'Again' }));
    expect(changes).toEqual([{ label: 'Again' }]);
  });

  it('resolves with no overrides when the dashboard never answers', async () => {
    vi.useFakeTimers();
    try {
      const { runtime } = setup();
      const channel = runtime.snoopPropsChannel('c', () => undefined, 500);
      vi.advanceTimersByTime(500);
      expect(await channel.ready).toEqual({});
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores messages from other windows, other components and malformed data', async () => {
    const { runtime, send } = setup();
    const changes: unknown[] = [];
    const channel = runtime.snoopPropsChannel('c', (next) => changes.push(next), 1000);
    send(message({ a: 1 }), { not: 'the parent' });
    send(message({ a: 1 }, 'other'));
    send({ source: 'snoop-dashboard', type: 'props', component: 'c', props: [1] });
    send('props');
    send(message({ ok: true }));
    expect(await channel.ready).toEqual({ ok: true });
    expect(changes).toEqual([]);
  });

  it('rejects invalid prop names and oversized overrides', async () => {
    const { runtime, send } = setup();
    const changes: unknown[] = [];
    const channel = runtime.snoopPropsChannel('c', (next) => changes.push(next), 1000);
    send(message({ 'bad name': 1 }));
    send(message({ big: 'x'.repeat(200_001) }));
    send(message({ ok: true }));
    expect(await channel.ready).toEqual({ ok: true });
    expect(changes).toEqual([]);
  });

  it('reports a rejected later render to onError', async () => {
    const { runtime, send } = setup();
    const errors: unknown[] = [];
    const channel = runtime.snoopPropsChannel(
      'c',
      () => Promise.reject(new Error('boom')) as unknown as void,
      1000,
      (cause: unknown) => errors.push(cause),
    );
    send(message({ a: 1 }));
    await channel.ready;
    send(message({ a: 2 }));
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toHaveLength(1);
  });

  it('posts to its own origin', () => {
    const { runtime, posted } = setup();
    runtime.snoopPropsChannel('c', () => undefined, 1000);
    expect(posted[0]?.target).toBe('http://canvas.test');
  });

  it('stops listening after dispose', () => {
    const { runtime, listeners } = setup();
    const channel = runtime.snoopPropsChannel('c', () => undefined, 1000);
    expect(listeners).toHaveLength(1);
    channel.dispose();
    expect(listeners).toHaveLength(0);
  });

  it('turns a function marker into a stub that reports calls, and never runs user code', async () => {
    const { runtime, posted, send } = setup();
    const channel = runtime.snoopPropsChannel('c', () => undefined, 1000);
    send(
      message({
        onOpen: { $snoopFn: true },
        data: { cb: { $snoopFn: true }, list: [1, { $snoopFn: true }] },
      }),
    );
    const props = (await channel.ready) as {
      onOpen: (...args: unknown[]) => void;
      data: { cb: (...args: unknown[]) => void; list: [number, (...args: unknown[]) => void] };
    };
    expect(typeof props.onOpen).toBe('function');
    props.onOpen('p1', { deep: { deeper: { deepest: 1 } } }, () => 1);
    props.data.cb();
    props.data.list[1]('x');
    const calls = posted
      .filter((entry) => entry.message.type === 'call')
      .map((entry) => entry.message);
    expect(calls.map((call) => call.prop)).toEqual(['onOpen', 'data.cb', 'data.list[1]']);
    expect(calls[0]?.args).toEqual(['p1', { deep: { deeper: '[...]' } }, '[function]']);
  });

  it('copies data without honouring __proto__', () => {
    const { runtime } = setup();
    const hostile = JSON.parse('{"__proto__": {"polluted": true}, "a": {"__proto__": {"b": 1}}}');
    const revived = runtime.snoopReviveProps(hostile, '', () => undefined) as Record<
      string,
      unknown
    >;
    expect(Object.keys(revived)).toEqual(['a']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(revived.a)).toBe(Object.prototype);
    expect((revived.a as Record<string, unknown>).b).toBeUndefined();
  });
});

describe('canvas protocol guards', () => {
  it('accepts a well-formed props message', () => {
    expect(isCanvasPropsMessage(message({ a: 1, 'aria-label': 'x', n: { $snoopFn: true } }))).toBe(
      true,
    );
    expect(isCanvasPropsMessage(message({}))).toBe(true);
  });

  it.each([
    ['wrong source', { ...message({}), source: 'x' }],
    ['wrong type', { ...message({}), type: 'x' }],
    ['empty component', message({}, '')],
    ['array props', { ...message({}), props: [] }],
    ['bad prop name', message({ 'a b': 1 })],
    ['__proto__ name', { ...message({}), props: JSON.parse('{"__proto__": 1}') }],
    ['function value', message({ a: () => 1 })],
    ['NaN', message({ a: Number.NaN })],
    ['class instance', message({ a: new Date() })],
    ['too large', message({ a: 'x'.repeat(300_000) })],
    ['null', null],
  ])('rejects %s', (_, value) => {
    expect(isCanvasPropsMessage(value)).toBe(false);
  });

  it('rejects overly deep values', () => {
    let deep: unknown = 1;
    for (let index = 0; index < 40; index++) deep = { n: deep };
    expect(isJsonValue(deep)).toBe(false);
  });

  it('parses canvas events and neutralises non-JSON call arguments', () => {
    expect(
      parseCanvasEvent({ source: 'snoop-canvas', component: 'c', type: 'props-ready' }),
    ).toEqual({
      source: 'snoop-canvas',
      component: 'c',
      type: 'props-ready',
    });
    expect(
      parseCanvasEvent({
        source: 'snoop-canvas',
        component: 'c',
        type: 'call',
        prop: 'onOpen',
        args: ['p1', () => 1],
      }),
    ).toMatchObject({ args: ['p1', '[unserializable]'] });
    expect(parseCanvasEvent({ source: 'snoop-canvas', component: 'c', type: 'call' })).toBeNull();
    expect(parseCanvasEvent({ source: 'other', component: 'c', type: 'props-ready' })).toBeNull();
  });

  it('validates and clamps size events', () => {
    const size = (height: unknown) =>
      parseCanvasEvent({ source: 'snoop-canvas', component: 'c', type: 'size', height });
    expect(size(140.4)).toMatchObject({ type: 'size', height: 140 });
    expect(size(-5)).toMatchObject({ height: 0 });
    expect(size(1e9)).toMatchObject({ height: 2000 });
    expect(size('140')).toBeNull();
    expect(size(Number.NaN)).toBeNull();
    expect(size(undefined)).toBeNull();
    expect(
      parseCanvasEvent({ source: 'other', component: 'c', type: 'size', height: 10 }),
    ).toBeNull();
  });
});
