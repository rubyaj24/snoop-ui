import { describe, expect, it } from 'vitest';
import type { Plugin } from 'vite';
import { loadAxeSource, snoop } from '../src/vite.js';

describe('axe-core serving', () => {
  it('serves a non-empty axe-core browser build on request', () => {
    const plugin = snoop().find((entry) => entry.name === 'snoop:axe-core') as Plugin;
    expect(plugin).toBeDefined();

    let handler: ((req: unknown, res: unknown, next: () => void) => void) | undefined;
    (plugin.configureServer as (server: unknown) => void)({
      middlewares: { use: (fn: typeof handler) => (handler = fn) },
    });

    const headers: Record<string, string> = {};
    let body = '';
    const res = {
      statusCode: 200,
      setHeader: (name: string, value: string) => (headers[name] = value),
      end: (chunk: string) => (body = chunk),
    };
    handler!({ url: '/__snoop/axe-core.js' }, res, () => undefined);

    expect(res.statusCode).toBe(200);
    expect(headers['Content-Type']).toBe('application/javascript');
    expect(body.length).toBeGreaterThan(1000);
    expect(body).toContain('axe');
  });

  it('loads the minified browser build, which defines window.axe when evaluated', () => {
    const source = loadAxeSource();
    expect(source).not.toBeNull();
    // axe-core attaches itself only to a window with getComputedStyle, as every
    // browser has. The agent evaluates the served text the same way, then reads
    // window.axe.
    const fakeWindow = { document: {}, getComputedStyle: () => ({}) };
    const axe = new Function('window', `${source}\n;return window.axe;`)(fakeWindow) as {
      version?: string;
      run?: unknown;
    };
    expect(typeof axe.run).toBe('function');
    expect(axe.version).toMatch(/^4\./);
  });
});
