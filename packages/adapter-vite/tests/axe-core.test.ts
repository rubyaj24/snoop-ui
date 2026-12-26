import { describe, expect, it } from 'vitest';
import type { Plugin } from 'vite';
import { snoop } from '../src/vite.js';

describe('axe-core serving', () => {
  it('serves a non-empty axe-core browser build', async () => {
    const plugin = snoop().find((entry) => entry.name === 'snoop:axe-core') as Plugin;
    expect(plugin).toBeDefined();
    await (plugin.buildStart as () => Promise<void>).call({});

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
});
