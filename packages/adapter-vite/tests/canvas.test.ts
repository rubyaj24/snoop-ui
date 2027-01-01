import ts from 'typescript';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import {
  CANVAS_PATH,
  CANVAS_ENTRY_SOURCE,
  VIRTUAL_CANVAS_ID,
  buildCanvasHtml,
  createCanvasPlugin,
  escapeHtmlAttribute,
  resolveCanvasComponent,
  resolveCanvasIsolation,
  resolveCanvasStyles,
  type CanvasState,
} from '../src/canvas';

const ROOT = '/work/app';

function node(overrides: Record<string, unknown> = {}) {
  return { id: 'c1', name: 'Card', file: 'src/Card.tsx', exportName: 'Card', ...overrides };
}

function stateWith(nodes: unknown[], rules: unknown[] = []): CanvasState {
  return {
    root: ROOT,
    manifest: { nodes },
    styles: { rules },
  } as unknown as CanvasState;
}

type Handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>;

function setup(state: CanvasState) {
  const handlers: Handler[] = [];
  const transformIndexHtml = vi.fn(async (_url: string, html: string) => `${html}<!--vite-->`);
  const error = vi.fn();
  const server = {
    middlewares: { use: (handler: Handler) => handlers.push(handler) },
    transformIndexHtml,
    config: { logger: { error } },
  } as unknown as ViteDevServer;
  const plugin = createCanvasPlugin(() => state) as Omit<
    Plugin,
    'configureServer' | 'resolveId' | 'load'
  > & {
    configureServer: (server: ViteDevServer) => void;
    resolveId: (id: string) => string | undefined;
    load: (id: string) => string | undefined;
  };
  plugin.configureServer(server);
  const handler = handlers[0];
  if (!handler) throw new Error('the canvas middleware was not registered');
  return { plugin, handler, transformIndexHtml, error };
}

function setupWithResolver(
  state: CanvasState,
  resolveId: (id: string) => Promise<string | undefined>,
) {
  const handlers: Handler[] = [];
  const server = {
    middlewares: { use: (handler: Handler) => handlers.push(handler) },
    transformIndexHtml: async (_url: string, html: string) => html,
    pluginContainer: { resolveId: async (id: string) => ({ id: await resolveId(id) }) },
    config: { logger: { error: vi.fn() } },
  } as unknown as ViteDevServer;
  const plugin = createCanvasPlugin(() => state) as unknown as {
    configureServer: (server: ViteDevServer) => void;
  };
  plugin.configureServer(server);
  const handler = handlers[0];
  if (!handler) throw new Error('the canvas middleware was not registered');
  return { handler };
}

function respond() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 0,
    body: undefined as string | undefined,
    headers,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    end(chunk?: string) {
      res.body = chunk;
    },
  };
  return res;
}

async function request(
  handler: Handler,
  url: string | undefined,
  method = 'GET',
): Promise<{ res: ReturnType<typeof respond>; next: ReturnType<typeof vi.fn> }> {
  const res = respond();
  const next = vi.fn();
  await handler({ url, method } as IncomingMessage, res as unknown as ServerResponse, next);
  return { res, next };
}

describe('canvas plugin module', () => {
  it('is a dev-only pre plugin', () => {
    const plugin = createCanvasPlugin(() => stateWith([]));
    expect(plugin.apply).toBe('serve');
    expect(plugin.enforce).toBe('pre');
  });

  it('resolves the virtual id and its resolved form, and ignores other ids', () => {
    const { plugin } = setup(stateWith([]));
    expect(plugin.resolveId(VIRTUAL_CANVAS_ID)).toBe(`\0${VIRTUAL_CANVAS_ID}`);
    expect(plugin.resolveId(`\0${VIRTUAL_CANVAS_ID}`)).toBe(`\0${VIRTUAL_CANVAS_ID}`);
    expect(plugin.resolveId('react')).toBeUndefined();
  });

  it('loads the mount module only for the resolved virtual id', () => {
    const { plugin } = setup(stateWith([]));
    expect(plugin.load(`\0${VIRTUAL_CANVAS_ID}`)).toBe(CANVAS_ENTRY_SOURCE);
    expect(plugin.load(VIRTUAL_CANVAS_ID)).toBeUndefined();
    expect(plugin.load('/src/main.tsx')).toBeUndefined();
  });
});

describe('canvas providers and fixtures', () => {
  const plan = {
    providers: [
      { name: 'ThemeProvider', module: './src/context.tsx', export: 'ThemeProvider', props: {} },
    ],
    fixtures: { user: { module: '@app/data', export: 'user' } },
  };

  it('loads root files under their root-relative URL and others through /@fs', async () => {
    const payload = await resolveCanvasIsolation(plan, ROOT, async (specifier) =>
      specifier === './src/context.tsx' ? `${ROOT}/src/context.tsx?v=1` : '/opt/lib/data.js',
    );
    expect(payload?.modules).toEqual({
      './src/context.tsx': { url: '/src/context.tsx' },
      '@app/data': { url: '/@fs/opt/lib/data.js' },
    });
  });

  it('reports a module that does not resolve instead of failing', async () => {
    const payload = await resolveCanvasIsolation(plan, ROOT, async () => undefined);
    expect(payload?.modules['./src/context.tsx']).toEqual({
      error: 'Could not resolve "./src/context.tsx" from the project root.',
    });
    expect(await resolveCanvasIsolation(undefined, ROOT, async () => undefined)).toBeUndefined();
  });

  it('writes literal import() calls and the plan into the canvas page', () => {
    const html = buildCanvasHtml({
      componentId: 'c1',
      isolation: {
        plan,
        modules: {
          './src/context.tsx': { url: '/src/context.tsx' },
          '@app/data': { error: 'bad </script>' },
        },
      },
    });
    expect(html).toContain('"./src/context.tsx": () => import("/src/context.tsx")');
    expect(html).toContain('Promise.reject');
    expect(html).not.toContain('bad </script>');
    expect(html).toContain('data-snoop-canvas-isolation="');
    expect(buildCanvasHtml({ componentId: 'c1' })).not.toContain('__SNOOP_CANVAS_MODULES__');
  });

  it('applies the wrappers in the entry module', () => {
    expect(CANVAS_ENTRY_SOURCE).toContain('snoopApplyIsolation(');
    expect(CANVAS_ENTRY_SOURCE).toContain('Object.hasOwn(modules, specifier)');
    expect(CANVAS_ENTRY_SOURCE).toContain('snoopReportIsolation(');
  });

  it('wires live prop overrides without reloading the canvas', () => {
    expect(CANVAS_ENTRY_SOURCE).toContain('snoopPropsChannel(componentId, render');
    // One root, re-rendered on each message; a crashed component gets another try.
    expect(CANVAS_ENTRY_SOURCE).toContain('reactRoot.render(');
    expect(CANVAS_ENTRY_SOURCE).toContain('getDerivedStateFromProps');
    const { diagnostics } = ts.transpileModule(CANVAS_ENTRY_SOURCE, {
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    expect(diagnostics).toEqual([]);
  });

  it('serves the plan for a component with configured providers', async () => {
    const state = {
      ...stateWith([node()]),
      isolation: {
        providers: [],
        summary: { supported: 1, wrappers: 0, limited: 0 },
        unmatchedKeys: [],
        components: {
          c1: { status: 'supported', needs: [], fixtures: {}, providers: plan.providers },
        },
      },
    } as unknown as CanvasState;
    const { handler } = setupWithResolver(state, async () => `${ROOT}/src/context.tsx`);
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(res.body).toContain('__SNOOP_CANVAS_MODULES__');
    expect(res.body).toContain('import(&quot;/src/context.tsx&quot;)'.replace(/&quot;/g, '"'));
  });
});

describe('canvas middleware', () => {
  it('passes other paths through to the next middleware', async () => {
    const { handler } = setup(stateWith([]));
    const { res, next } = await request(handler, '/ui/');
    expect(next).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(0);
  });

  it('passes through a request without a usable URL', async () => {
    const { handler } = setup(stateWith([]));
    const { next } = await request(handler, 'http://[bad');
    expect(next).toHaveBeenCalledOnce();
  });

  it.each(['POST', 'PUT', 'DELETE', 'PATCH'])(
    'answers %s with 405 and an Allow header',
    async (method) => {
      const { handler, transformIndexHtml } = setup(stateWith([node()]));
      const { res, next } = await request(handler, CANVAS_PATH, method);
      expect(res.statusCode).toBe(405);
      expect(res.headers.allow).toBe('GET, HEAD');
      expect(next).not.toHaveBeenCalled();
      expect(transformIndexHtml).not.toHaveBeenCalled();
    },
  );

  it('serves the selected component with its resolved attributes', async () => {
    const rules = [
      { file: 'src/index.css', module: false },
      { file: 'src/Card.module.css', module: true },
    ];
    const { handler, transformIndexHtml } = setup(stateWith([node()], rules));
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).toContain('data-snoop-canvas-component="c1"');
    expect(res.body).toContain('data-snoop-canvas-name="Card"');
    expect(res.body).toContain(`data-snoop-canvas-url="/@fs${ROOT}/src/Card.tsx"`);
    expect(res.body).toContain('data-snoop-canvas-export="Card"');
    expect(res.body).toContain(`data-snoop-canvas-css="/@fs${ROOT}/src/index.css"`);
    expect(res.body).toContain('data-snoop-canvas-load-error=""');
    // Vite's transform runs on the page so the agent and HMR client are injected.
    expect(transformIndexHtml).toHaveBeenCalledWith(CANVAS_PATH, expect.any(String));
    expect(res.body).toContain('<!--vite-->');
  });

  it('serves an empty canvas when no component is selected', async () => {
    const { handler } = setup(stateWith([node()]));
    const { res } = await request(handler, CANVAS_PATH);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('data-snoop-canvas-component=""');
    expect(res.body).toContain('data-snoop-canvas-url=""');
    expect(res.body).toContain('data-snoop-canvas-load-error=""');
  });

  it('reports an unknown component as a load error in the page', async () => {
    const { handler } = setup(stateWith([node()]));
    const { res } = await request(handler, `${CANVAS_PATH}?component=missing`);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(
      'data-snoop-canvas-load-error="Component &quot;missing&quot; is not in the manifest. Run a rescan."',
    );
    expect(res.body).toContain('data-snoop-canvas-url=""');
  });

  it('reports an unsafe component path instead of importing it', async () => {
    const { handler } = setup(stateWith([node({ file: '../outside/Card.tsx' })]));
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(res.body).toContain('Unsafe component path');
    expect(res.body).toContain('data-snoop-canvas-url=""');
  });

  it('escapes the component id and error text in HTML attributes', async () => {
    const { handler } = setup(stateWith([node()]));
    const evil = '"><script>alert(1)</script>';
    const { res } = await request(handler, `${CANVAS_PATH}?component=${encodeURIComponent(evil)}`);
    expect(res.body).not.toContain('<script>alert(1)</script>');
    expect(res.body).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('answers HEAD with the headers and no body', async () => {
    const { handler, transformIndexHtml } = setup(stateWith([node()]));
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`, 'HEAD');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).toBeUndefined();
    expect(transformIndexHtml).toHaveBeenCalledOnce();
  });

  it('sets Cache-Control: no-store and nosniff', async () => {
    const { handler } = setup(stateWith([node()]));
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('reads the latest state on every request', async () => {
    let state = stateWith([]);
    const handlers: Handler[] = [];
    const plugin = createCanvasPlugin(() => state) as Omit<Plugin, 'configureServer'> & {
      configureServer: (server: ViteDevServer) => void;
    };
    plugin.configureServer({
      middlewares: { use: (handler: Handler) => handlers.push(handler) },
      transformIndexHtml: async (_url: string, html: string) => html,
      config: { logger: { error: vi.fn() } },
    } as unknown as ViteDevServer);
    const handler = handlers[0] as Handler;

    const before = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(before.res.body).toContain('is not in the manifest');
    state = stateWith([node()]);
    const after = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(after.res.body).toContain('data-snoop-canvas-name="Card"');
  });

  it('answers 500 and logs when the page cannot be built', async () => {
    const { handler, transformIndexHtml, error } = setup(stateWith([node()]));
    transformIndexHtml.mockRejectedValueOnce(new Error('boom'));
    const { res } = await request(handler, `${CANVAS_PATH}?component=c1`);
    expect(res.statusCode).toBe(500);
    expect(res.body).toBe('The Snoop canvas could not be loaded.');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });
});

describe('resolveCanvasComponent', () => {
  it('resolves a named export to a /@fs URL', () => {
    expect(resolveCanvasComponent(node() as never, ROOT)).toEqual({
      url: `/@fs${ROOT}/src/Card.tsx`,
      exportName: 'Card',
    });
  });

  it('falls back to the component name and accepts a default export', () => {
    expect(resolveCanvasComponent(node({ exportName: undefined }) as never, ROOT)).toMatchObject({
      exportName: 'Card',
    });
    expect(resolveCanvasComponent(node({ exportName: 'default' }) as never, ROOT)).toMatchObject({
      exportName: 'default',
    });
  });

  it('refuses export names that are not identifiers', () => {
    expect(resolveCanvasComponent(node({ exportName: 'a-b' }) as never, ROOT)).toEqual({
      error: 'Unsupported export name "a-b"',
    });
  });

  it.each([
    '../x/Card.tsx',
    '/etc/Card.tsx',
    'src\\Card.tsx',
    'src/Card.txt',
    'src/../../Card.tsx',
  ])('refuses the unsafe path %s', (file) => {
    expect(resolveCanvasComponent(node({ file }) as never, ROOT)).toEqual({
      error: `Unsafe component path "${file}"`,
    });
  });
});

describe('resolveCanvasStyles', () => {
  it('returns sorted unique global stylesheets and skips modules and non-CSS files', () => {
    const styles = {
      rules: [
        { file: 'src/b.css', module: false },
        { file: 'src/a.css', module: false },
        { file: 'src/b.css', module: false },
        { file: 'src/x.module.css', module: true },
        { file: 'src/inline.tsx', module: false },
        { file: '../escape.css', module: false },
      ],
    };
    expect(resolveCanvasStyles(styles as never, ROOT)).toEqual([
      `/@fs${ROOT}/src/a.css`,
      `/@fs${ROOT}/src/b.css`,
    ]);
  });
});

describe('buildCanvasHtml and escapeHtmlAttribute', () => {
  it('escapes the characters that can break out of an attribute', () => {
    expect(escapeHtmlAttribute(`a&b"c<d>e`)).toBe('a&amp;b&quot;c&lt;d&gt;e');
  });

  it('imports the virtual canvas module and defaults the export to default', () => {
    const html = buildCanvasHtml({ componentId: '' });
    expect(html).toContain(`import '${VIRTUAL_CANVAS_ID}'`);
    expect(html).toContain('data-snoop-canvas-export="default"');
  });
});
