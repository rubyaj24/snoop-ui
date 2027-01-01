import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSnoopMiddleware,
  emptyManifest,
  emptyStyleIndex,
  emptyDiagnostics,
  MAX_STORY_ARGS_BYTES,
  type ScanService,
  type ScanSnapshot,
} from '../../src/server/index.js';
import { runMeasuredRules } from '../../src/rules/index.js';
import { ConfigSchema } from '../../src/schema/config.js';

type MiddlewareService = Pick<
  ScanService,
  'getSnapshot' | 'getStyles' | 'getDiagnostics' | 'token' | 'getMeasuredDiagnostics'
>;

let server: Server | undefined;
let clientDir: string | undefined;
const temporaryDirectories: string[] = [];

async function createClientDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-http-'));
  temporaryDirectories.push(directory);
  await writeFile(join(directory, 'index.html'), '<!doctype html><title>Snoop</title>', 'utf8');
  await mkdir(join(directory, 'assets'), { recursive: true });
  await writeFile(join(directory, 'assets/app.js'), 'console.log("dashboard");\n', 'utf8');
  return directory;
}

function createService(): MiddlewareService {
  const snapshot: ScanSnapshot = {
    status: 'ready',
    manifest: {
      ...emptyManifest(),
      tokens: { '--space-1': '4px' },
      nodes: [
        {
          id: 'cmp:src/App.tsx#App',
          kind: 'component',
          name: 'App',
          file: 'src/App.tsx',
          exportName: 'default',
          props: [],
        },
      ],
    },
    diagnostics: emptyDiagnostics(),
    stats: {
      files: 1,
      parsedFiles: 1,
      cachedFiles: 0,
      components: 1,
      edges: 0,
      errors: 0,
    },
    updatedAt: 1234,
  };

  return {
    token: 'session-token',
    getSnapshot: () => snapshot,
    getStyles: () => ({
      ...emptyStyleIndex(),
      tokens: { '--space-1': '4px' },
      rules: [
        {
          id: 'rule-1',
          file: 'src/app.css',
          selector: '.card',
          declarations: [{ property: 'padding', value: '16px', important: false, line: 2, col: 3 }],
          atRules: [],
          module: false,
          line: 1,
          col: 1,
        },
      ],
    }),
    getDiagnostics: () => emptyDiagnostics(),
    getMeasuredDiagnostics: (elements) =>
      runMeasuredRules({
        manifest: snapshot.manifest,
        styleIndex: emptyStyleIndex(),
        config: ConfigSchema.parse({}),
        measuredElements: elements,
      }).diagnostics,
  };
}

async function start(
  options: Parameters<typeof createSnoopMiddleware>[0] = {
    service: createService(),
    clientDir: clientDir ?? '',
  },
): Promise<string> {
  // First bind to port 0 to get a port, then create middleware with that port,
  // then re-bind to the same port.
  const tempServer = createServer();
  await new Promise<void>((resolve) => tempServer.listen(0, '127.0.0.1', resolve));
  const port = (tempServer.address() as AddressInfo).port;
  tempServer.close();

  const middleware = createSnoopMiddleware({
    ...options,
    serverHost: `127.0.0.1:${port}`,
  });

  server = createServer((req, res) => {
    middleware(req, res, () => {
      res.statusCode = 404;
      res.setHeader('X-Snoop-Next', 'yes');
      res.end('host app');
    });
  });

  await new Promise<void>((resolve) => server?.listen(port, '127.0.0.1', resolve));
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (!server) {
      resolve();
      return;
    }

    server.close(() => resolve());
    server.closeAllConnections();
  });
  server = undefined;

  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('createSnoopMiddleware CORS', () => {
  const appOrigin = 'http://localhost:3000';

  it('allows the session request from a listed origin only', async () => {
    clientDir = await createClientDir();
    const url = await start({
      service: createService(),
      clientDir,
      allowedOrigins: [appOrigin],
    });

    const allowed = await fetch(`${url}/__snoop/session`, { headers: { Origin: appOrigin } });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('access-control-allow-origin')).toBe(appOrigin);
    expect(allowed.headers.get('vary')).toBe('Origin');

    const rejected = await fetch(`${url}/__snoop/session`, {
      headers: { Origin: 'http://evil.example' },
    });
    expect(rejected.headers.get('access-control-allow-origin')).toBeNull();

    const none = await fetch(`${url}/__snoop/session`);
    expect(none.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('serves axe-core to a listed origin when an axe file is configured', async () => {
    clientDir = await createClientDir();
    const axeFile = join(clientDir, 'axe.min.js');
    await writeFile(axeFile, 'window.axe = { run: async () => ({ violations: [] }) };');
    const url = await start({
      service: createService(),
      clientDir,
      allowedOrigins: [appOrigin],
      axeFile,
    });

    const allowed = await fetch(`${url}/__snoop/axe-core.js`, { headers: { Origin: appOrigin } });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('content-type')).toContain('text/javascript');
    expect(allowed.headers.get('access-control-allow-origin')).toBe(appOrigin);
    expect(await allowed.text()).toContain('window.axe');

    const rejected = await fetch(`${url}/__snoop/axe-core.js`, {
      headers: { Origin: 'http://evil.example' },
    });
    expect(rejected.headers.get('access-control-allow-origin')).toBeNull();

    const without = await start({ service: createService(), clientDir });
    expect((await fetch(`${without}/__snoop/axe-core.js`)).status).toBe(404);
  });

  it('answers preflight with Private Network Access for a listed origin', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: createService(), clientDir, allowedOrigins: [appOrigin] });

    const ok = await fetch(`${url}/__snoop/session`, {
      method: 'OPTIONS',
      headers: { Origin: appOrigin, 'Access-Control-Request-Private-Network': 'true' },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(appOrigin);
    expect(ok.headers.get('access-control-allow-private-network')).toBe('true');

    const denied = await fetch(`${url}/__snoop/session`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://evil.example' },
    });
    expect(denied.status).toBe(403);
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('createSnoopMiddleware', () => {
  it('serves the dashboard at the base path', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/ui`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toContain('<title>Snoop</title>');
  });

  it('advertises isolated canvas support when the adapter provides it', async () => {
    clientDir = await createClientDir();
    const url = await start({
      service: createService(),
      clientDir,
      canvas: true,
    });

    const session = await fetch(`${url}/__snoop/session`);
    expect(await session.json()).toMatchObject({ canvas: true });
  });

  it('reports detected project capabilities in the session', async () => {
    clientDir = await createClientDir();
    const root = await mkdtemp(join(tmpdir(), 'snoop-caps-'));
    try {
      await writeFile(
        join(root, 'package.json'),
        JSON.stringify({
          dependencies: { react: '^19.0.0' },
          devDependencies: { tailwindcss: '^4.1.0' },
        }),
      );
      const url = await start({ service: createService(), clientDir, root, framework: 'next' });

      const session = (await (await fetch(`${url}/__snoop/session`)).json()) as {
        capabilities: unknown;
      };
      expect(session.capabilities).toEqual({
        framework: 'next',
        react: '^19.0.0',
        tailwind: '^4.1.0',
        testRunner: null,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('serves dashboard assets from the API prefix', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/__snoop/assets/app.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(await response.text()).toContain('dashboard');
  });

  it('advertises a canvas the app serves itself', async () => {
    clientDir = await createClientDir();
    const url = await start({
      service: createService(),
      clientDir,
      canvasUrl: 'http://localhost:3000/snoop-canvas',
    });
    expect(await (await fetch(`${url}/__snoop/session`)).json()).toMatchObject({
      canvas: false,
      canvasUrl: 'http://localhost:3000/snoop-canvas',
    });
  });

  it('reports how many findings the baseline hides', async () => {
    clientDir = await createClientDir();
    const service = createService();
    const snapshot = service.getSnapshot();
    const withBaseline = {
      ...service,
      getSnapshot: () => ({ ...snapshot, baselinedCount: 3 }),
    };
    const url = await start({ service: withBaseline, clientDir });

    expect(await (await fetch(`${url}/__snoop/diagnostics`)).json()).toMatchObject({
      version: 1,
      baselinedCount: 3,
    });
    expect(await (await fetch(`${url}/__snoop/status`)).json()).toMatchObject({
      baselinedCount: 3,
    });

    const plain = await start({ service: createService(), clientDir });
    expect(await (await fetch(`${plain}/__snoop/diagnostics`)).json()).not.toHaveProperty(
      'baselinedCount',
    );
  });

  it('exposes the session, manifest, status, and health endpoints', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const session = await fetch(`${url}/__snoop/session`);
    expect(await session.json()).toEqual({
      token: 'session-token',
      basePath: '/ui',
      appUrl: '/',
      canvas: false,
      sweep: { routes: [], maxRoutes: 20, settleMs: 800 },
    });

    const manifest = await fetch(`${url}/__snoop/manifest`);
    expect(manifest.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await manifest.json()).toMatchObject({
      version: 1,
      tokens: { '--space-1': '4px' },
      nodes: [{ name: 'App' }],
    });

    const status = await fetch(`${url}/__snoop/status`);
    expect(await status.json()).toMatchObject({
      status: 'ready',
      stats: { components: 1 },
      updatedAt: 1234,
    });

    const styles = await fetch(`${url}/__snoop/styles`);
    expect(styles.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await styles.json()).toMatchObject({
      version: 1,
      tokens: { '--space-1': '4px' },
      rules: [{ file: 'src/app.css', selector: '.card' }],
    });

    const health = await fetch(`${url}/__snoop/health`);
    expect(await health.json()).toEqual({ ok: true });

    const diagnostics = await fetch(`${url}/__snoop/diagnostics`);
    expect(diagnostics.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await diagnostics.json()).toMatchObject({
      version: 1,
      diagnostics: [],
    });
  });

  it('allows HEAD requests without a body', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/__snoop/health`, { method: 'HEAD' });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength('{"ok":true}')));
    expect(await response.text()).toBe('');
  });

  it('rejects write methods with 405', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/__snoop/manifest`, { method: 'POST' });

    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
    expect(await response.json()).toEqual({ error: 'Method not allowed' });
  });

  it('returns JSON 404 for unknown API routes', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/__snoop/nope`);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });

  it('refuses to escape the dashboard directory', async () => {
    const root = await mkdtemp(join(tmpdir(), 'snoop-http-root-'));
    temporaryDirectories.push(root);
    clientDir = join(root, 'client');
    await writeFile(join(root, 'secret.txt'), 'do not serve', 'utf8');
    await createClientDirAt(clientDir);

    const url = await start();

    const response = await fetch(`${url}/__snoop/%2e%2e%2fsecret.txt`);

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('do not serve');
  });

  it('falls through for paths that are not Snoop routes', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/api/users`);

    expect(response.status).toBe(404);
    expect(response.headers.get('x-snoop-next')).toBe('yes');
    expect(await response.text()).toBe('host app');
  });

  it('supports a custom base path', async () => {
    clientDir = await createClientDir();
    const url = await start({
      service: createService(),
      clientDir,
      basePath: '/inspect',
      appUrl: '/app',
    });

    expect((await fetch(`${url}/ui`)).status).toBe(404);
    expect((await fetch(`${url}/inspect`)).status).toBe(200);

    const session = await fetch(`${url}/__snoop/session`);
    expect(await session.json()).toMatchObject({
      basePath: '/inspect',
      appUrl: '/app',
      canvas: false,
    });
  });

  it('returns 503 when the dashboard has not been built', async () => {
    clientDir = await mkdtemp(join(tmpdir(), 'snoop-http-empty-'));
    temporaryDirectories.push(clientDir);
    const url = await start();

    const response = await fetch(`${url}/ui`);

    expect(response.status).toBe(503);
    expect(await response.text()).toContain('dashboard is not built');
  });
});

async function createClientDirAt(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), '<!doctype html><title>Snoop</title>', 'utf8');
}

describe('POST /__snoop/measured', () => {
  const rect = { x: 0, y: 0, width: 0, height: 10, top: 0, left: 0, right: 0, bottom: 10 };
  const body = JSON.stringify({
    route: '/pricing',
    elements: [{ src: 'src/App.tsx:3:4', tag: 'div', rect }],
  });
  const headers = { 'x-snoop-token': 'session-token', 'content-type': 'application/json' };

  async function boot(): Promise<string> {
    clientDir = await createClientDir();
    return start();
  }

  it('returns measured-rule diagnostics for the supplied elements', async () => {
    const url = await boot();
    const response = await fetch(`${url}/__snoop/measured`, { method: 'POST', headers, body });

    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const json = (await response.json()) as { route: string; diagnostics: Array<{ code: string }> };
    expect(json.route).toBe('/pricing');
    expect(json.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(['layout/zero-size']);
  });

  it('rejects a missing or wrong token', async () => {
    const url = await boot();
    const missing = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const wrong = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, 'x-snoop-token': 'nope' },
      body,
    });

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
  });

  it('rejects cross-origin requests and sends no CORS headers', async () => {
    const url = await boot();
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, Origin: 'http://localhost:3000' },
      body,
    });

    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();

    const preflight = await fetch(`${url}/__snoop/measured`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(preflight.status).toBe(403);
  });

  it('rejects oversize bodies', async () => {
    const url = await boot();
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ route: '/', elements: [], pad: 'x'.repeat(2 * 1024 * 1024) }),
    });

    expect(response.status).toBe(413);
  });

  it('rejects oversize streamed bodies without a content length', async () => {
    const url = await boot();
    const chunk = new TextEncoder().encode('x'.repeat(256 * 1024));
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ >= 12) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers,
      body,
      duplex: 'half',
    } as RequestInit);

    expect(response.status).toBe(413);
  });

  it('rejects malformed bodies', async () => {
    const url = await boot();
    const post = (payload: string) =>
      fetch(`${url}/__snoop/measured`, { method: 'POST', headers, body: payload });

    expect((await post('{not json')).status).toBe(400);
    expect((await post(JSON.stringify({ route: 'pricing', elements: [] }))).status).toBe(400);
    expect((await post(JSON.stringify({ route: '/', elements: [{ src: 'a' }] }))).status).toBe(400);
    expect(
      (
        await fetch(`${url}/__snoop/measured`, {
          method: 'POST',
          headers: { 'x-snoop-token': 'session-token', 'content-type': 'text/plain' },
          body,
        })
      ).status,
    ).toBe(415);
  });

  it('keeps other routes read-only', async () => {
    const url = await boot();
    const other = await fetch(`${url}/__snoop/manifest`, { method: 'POST', headers, body });
    expect(other.status).toBe(405);
    expect(other.headers.get('allow')).toBe('GET, HEAD');

    const put = await fetch(`${url}/__snoop/measured`, { method: 'PUT', headers, body });
    expect(put.status).toBe(405);
  });
});

describe('forwardedHosts (proxied through the host app)', () => {
  const appHost = 'localhost:3000';
  const appOrigin = `http://${appHost}`;
  const rect = { x: 0, y: 0, width: 10, height: 10, top: 0, left: 0, right: 10, bottom: 10 };
  const body = JSON.stringify({
    route: '/',
    elements: [{ src: 'src/App.tsx:3:4', tag: 'div', rect }],
  });
  const headers = { 'x-snoop-token': 'session-token', 'content-type': 'application/json' };

  async function boot(forwardedHosts?: readonly string[]): Promise<string> {
    clientDir = await createClientDir();
    return start({
      service: createService(),
      clientDir,
      ...(forwardedHosts ? { forwardedHosts } : {}),
    });
  }

  it('accepts a proxied same-origin POST with the token', async () => {
    const url = await boot([appHost]);
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, Origin: appOrigin, 'X-Forwarded-Host': appHost },
      body,
    });

    expect(response.status).toBe(200);
  });

  it('still requires the token through the proxy', async () => {
    const url = await boot([appHost]);
    const init = { method: 'POST', body };
    const missing = await fetch(`${url}/__snoop/measured`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        Origin: appOrigin,
        'X-Forwarded-Host': appHost,
      },
    });
    const bad = await fetch(`${url}/__snoop/measured`, {
      ...init,
      headers: {
        ...headers,
        'x-snoop-token': 'nope',
        Origin: appOrigin,
        'X-Forwarded-Host': appHost,
      },
    });

    expect(missing.status).toBe(401);
    expect(bad.status).toBe(401);
  });

  it('rejects a rebinding host in X-Forwarded-Host on every Snoop path', async () => {
    const url = await boot([appHost]);
    for (const path of ['/__snoop/session', '/__snoop/manifest', '/ui', '/ui/diff']) {
      const response = await fetch(`${url}${path}`, {
        headers: { 'X-Forwarded-Host': 'evil.test:3000' },
      });
      expect(response.status).toBe(403);
    }
  });

  it('rejects a forged forwarded host paired with an evil Origin', async () => {
    const url = await boot([appHost]);
    const forgedHost = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, Origin: 'http://evil.test', 'X-Forwarded-Host': 'evil.test' },
      body,
    });
    const evilOrigin = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, Origin: 'http://evil.test', 'X-Forwarded-Host': appHost },
      body,
    });

    expect(forgedHost.status).toBe(403);
    expect(evilOrigin.status).toBe(403);
  });

  it('keeps the same-origin check for the tests endpoint on the forwarded host', async () => {
    const url = await boot([appHost]);
    const evil = await fetch(`${url}/__snoop/tests?component=x`, {
      headers: { ...headers, Origin: 'http://evil.test', 'X-Forwarded-Host': appHost },
    });
    const proxied = await fetch(`${url}/__snoop/tests?component=x`, {
      headers: { ...headers, Origin: appOrigin, 'X-Forwarded-Host': appHost },
    });

    expect(evil.status).toBe(403);
    expect(proxied.status).toBe(404);
  });

  it('ignores X-Forwarded-Host when the option is not set', async () => {
    const url = await boot();
    const session = await fetch(`${url}/__snoop/session`, {
      headers: { 'X-Forwarded-Host': 'evil.test' },
    });
    const proxiedPost = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: { ...headers, Origin: appOrigin, 'X-Forwarded-Host': appHost },
      body,
    });

    expect(session.status).toBe(200);
    expect(proxiedPost.status).toBe(403);
  });

  it('still rejects a bad Host header with forwardedHosts set', async () => {
    const url = await boot([appHost]);
    const { port } = new URL(url);
    const response = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/__snoop/session', headers: { Host: 'evil.test' } },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      req.end();
    });

    expect(response).toBe(403);
  });
});

describe('dashboard SPA fallback', () => {
  it('serves the dashboard for any sub-route under the base path', async () => {
    clientDir = await createClientDir();
    const url = await start();

    for (const path of ['/ui/diff', '/ui/usage', '/ui/usage/', '/ui/some/deep/route']) {
      const response = await fetch(`${url}${path}`);
      expect(response.status, path).toBe(200);
      expect(await response.text()).toContain('<title>Snoop</title>');
    }
  });

  it('does not serve the dashboard for asset-like or unrelated paths', async () => {
    clientDir = await createClientDir();
    const url = await start();

    expect((await fetch(`${url}/ui/missing.js`)).headers.get('x-snoop-next')).toBe('yes');
    expect((await fetch(`${url}/uix`)).headers.get('x-snoop-next')).toBe('yes');
    expect((await fetch(`${url}/api/diff`)).headers.get('x-snoop-next')).toBe('yes');
  });

  it('only matches the root for a root base path', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: createService(), clientDir, basePath: '/' });

    expect((await fetch(`${url}/`)).status).toBe(200);
    expect((await fetch(`${url}/diff`)).headers.get('x-snoop-next')).toBe('yes');
  });
});

describe('GET /__snoop/tests', () => {
  const headers = { 'x-snoop-token': 'session-token' };

  it('requires the session token and rejects cross-origin requests', async () => {
    clientDir = await createClientDir();
    const url = await start();
    const endpoint = `${url}/__snoop/tests?component=${encodeURIComponent('cmp:src/App.tsx#App')}`;

    expect((await fetch(endpoint)).status).toBe(401);
    expect(
      (await fetch(endpoint, { headers: { ...headers, 'x-snoop-token': 'nope' } })).status,
    ).toBe(401);

    const crossOrigin = await fetch(endpoint, {
      headers: { ...headers, Origin: 'http://evil.local' },
    });
    expect(crossOrigin.status).toBe(403);
    expect(crossOrigin.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('returns 404 for an unknown component and 405 for writes', async () => {
    clientDir = await createClientDir();
    const url = await start();

    expect((await fetch(`${url}/__snoop/tests?component=nope`, { headers })).status).toBe(404);
    const post = await fetch(`${url}/__snoop/tests`, { method: 'POST', headers });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
  });

  it('returns Snoop diagnostics for the component', async () => {
    clientDir = await createClientDir();
    const service = createService();
    const url = await start({
      service: {
        ...service,
        getDiagnostics: () => ({
          ...emptyDiagnostics(),
          diagnostics: [
            {
              code: 'style/hardcoded-value',
              severity: 'warning',
              confidence: 'EXTRACTED',
              file: 'src/App.tsx',
              range: { start: { line: 1, col: 1 }, end: { line: 1, col: 10 } },
              message: 'Hardcoded value',
              fingerprint: 'fp-1',
            },
          ],
        }),
      },
      clientDir,
      root: await mkdtemp(join(tmpdir(), 'snoop-http-root-')),
    });

    const response = await fetch(
      `${url}/__snoop/tests?component=${encodeURIComponent('cmp:src/App.tsx#App')}`,
      { headers },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    const json = (await response.json()) as {
      componentId: string;
      diagnostics: Array<{ fingerprint: string }>;
      runnerError: string;
    };
    expect(json.componentId).toBe('cmp:src/App.tsx#App');
    expect(json.diagnostics.map((d) => d.fingerprint)).toEqual(['fp-1']);
    expect(json.runnerError).toMatch(/No local Vitest or Jest/);
  });
});

describe('GET /__snoop/stories', () => {
  const headers = { 'x-snoop-token': 'session-token' };
  const component = 'cmp:src/App.tsx#App';
  const storyId = 'story:src/App.stories.tsx#Primary';
  const bigId = 'story:src/App.stories.tsx#Big';

  function storyService(bigBytes = 0): MiddlewareService {
    const service = createService();
    const snapshot = service.getSnapshot();
    const story = (id: string, exportName: string, args: Record<string, string>) => ({
      id,
      exportName,
      name: exportName,
      loc: { start: { line: 1, col: 1 }, end: { line: 1, col: 1 } },
      args,
      skippedArgs: [] as string[],
      limitations: [] as { kind: 'render'; reason: string }[],
    });
    return {
      ...service,
      getSnapshot: () => ({
        ...snapshot,
        manifest: {
          ...snapshot.manifest,
          storybook: {
            configStatus: 'none',
            globs: [],
            files: [
              {
                file: 'src/App.stories.tsx',
                format: 'csf3',
                componentId: component,
                argTypes: {},
                stories: [
                  story(storyId, 'Primary', { label: 'Go' }),
                  story(bigId, 'Big', { label: 'x'.repeat(bigBytes) }),
                ],
              },
            ],
          },
        },
      }),
    };
  }

  const endpoint = (url: string, story = storyId, id = component) =>
    `${url}/__snoop/stories?component=${encodeURIComponent(id)}&story=${encodeURIComponent(story)}`;

  it('returns the literal args of a story', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: storyService(), clientDir });
    const response = await fetch(endpoint(url), { headers });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ args: { label: 'Go' } });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('requires the session token and rejects cross-origin and foreign Host requests', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: storyService(), clientDir });
    expect((await fetch(endpoint(url))).status).toBe(401);
    expect((await fetch(endpoint(url), { headers: { 'x-snoop-token': 'nope' } })).status).toBe(401);
    expect(
      (await fetch(endpoint(url), { headers: { ...headers, Origin: 'http://evil.local' } })).status,
    ).toBe(403);
    const rebound = await new Promise<number>((resolve, reject) => {
      const { port, pathname, search } = new URL(endpoint(url));
      httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: pathname + search,
          headers: { ...headers, Host: 'evil.test' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      )
        .on('error', reject)
        .end();
    });
    expect(rebound).toBe(403);
  });

  it('validates the query, and answers 404 and 405', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: storyService(), clientDir });
    expect((await fetch(`${url}/__snoop/stories`, { headers })).status).toBe(400);
    expect((await fetch(`${url}/__snoop/stories?component=x`, { headers })).status).toBe(400);
    expect((await fetch(endpoint(url, 'story:nope#X'), { headers })).status).toBe(404);
    expect((await fetch(endpoint(url, storyId, 'cmp:other#X'), { headers })).status).toBe(404);
    const post = await fetch(endpoint(url), { method: 'POST', headers });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
  });

  it('answers HEAD like GET without a body', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: storyService(), clientDir });
    const get = await fetch(endpoint(url), { headers });
    const head = await fetch(endpoint(url), { method: 'HEAD', headers });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-type')).toBe(get.headers.get('content-type'));
    expect(head.headers.get('content-length')).toBe(get.headers.get('content-length'));
    expect(await head.text()).toBe('');
    expect((await fetch(endpoint(url, 'story:nope#X'), { method: 'HEAD', headers })).status).toBe(
      404,
    );
    expect((await fetch(endpoint(url), { method: 'HEAD' })).status).toBe(401);
  });

  it('serves 50 KB args and refuses args over the limit with a clear message', async () => {
    clientDir = await createClientDir();
    const url = await start({ service: storyService(50_000), clientDir });
    const ok = await fetch(endpoint(url, bigId), { headers });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { args: { label: string } }).args.label).toHaveLength(50_000);

    const huge = await start({ service: storyService(MAX_STORY_ARGS_BYTES + 1), clientDir });
    const refused = await fetch(endpoint(huge, bigId), { headers });
    expect(refused.status).toBe(413);
    expect(((await refused.json()) as { error: string }).error).toMatch(/preview limit/);
  });
});

describe('/__snoop/scenarios', () => {
  const component = 'cmp:src/App.tsx#App';
  const json = { 'x-snoop-token': 'session-token', 'content-type': 'application/json' };
  const endpoint = (url: string, id = component) =>
    `${url}/__snoop/scenarios?component=${encodeURIComponent(id)}`;
  const body = (scenarios: unknown) => JSON.stringify({ scenarios });
  const revisionOf = async (url: string, id = component): Promise<string> =>
    ((await (await fetch(endpoint(url, id), { headers: json })).json()) as { revision: string })
      .revision;
  const save = async (url: string, scenarios: unknown, extra: Record<string, unknown> = {}) =>
    fetch(endpoint(url), {
      method: 'PUT',
      headers: { ...json, 'if-match': `"${await revisionOf(url)}"` },
      body: JSON.stringify({ scenarios, ...extra }),
    });

  async function setup(): Promise<{ url: string; root: string }> {
    clientDir = await createClientDir();
    const root = await mkdtemp(join(tmpdir(), 'snoop-scenarios-'));
    temporaryDirectories.push(root);
    const url = await start({ service: createService(), clientDir, root });
    return { url, root };
  }

  it('saves, lists, and deletes scenarios under .snoop/scenarios only', async () => {
    const { url, root } = await setup();
    const scenarios = [{ name: 'Long text', overrides: { title: 'x', liked: true } }];
    const put = await save(url, scenarios);
    expect(put.status).toBe(200);
    expect(put.headers.get('access-control-allow-origin')).toBeNull();
    const list = await fetch(endpoint(url), { headers: json });
    expect(await list.json()).toMatchObject({ scenarios });
    const { readdir } = await import('node:fs/promises');
    expect(await readdir(join(root, '.snoop'))).toEqual(['scenarios']);
    expect(await readdir(join(root, '.snoop', 'scenarios'))).toHaveLength(1);
    const bare = await fetch(endpoint(url), { method: 'DELETE', headers: json });
    expect(bare.status).toBe(428);
    const stale = await fetch(endpoint(url), {
      method: 'DELETE',
      headers: { ...json, 'if-match': '"stale"' },
    });
    expect(stale.status).toBe(412);
    const removed = await fetch(endpoint(url), {
      method: 'DELETE',
      headers: { ...json, 'if-match': `"${await revisionOf(url)}"` },
    });
    expect(removed.status).toBe(200);
    expect(await readdir(join(root, '.snoop', 'scenarios'))).toEqual([]);
    expect(await (await fetch(endpoint(url), { headers: json })).json()).toMatchObject({
      scenarios: [],
      revision: 'missing',
    });
  });

  it('writes identical bytes for the same input, with sorted keys and no timestamps', async () => {
    const { url, root } = await setup();
    const { readdir, readFile } = await import('node:fs/promises');
    const saveOverrides = async (overrides: Record<string, unknown>) => {
      await save(url, [{ name: 'A', overrides }]);
      const [file] = await readdir(join(root, '.snoop', 'scenarios'));
      return readFile(join(root, '.snoop', 'scenarios', file ?? ''), 'utf8');
    };
    const first = await saveOverrides({ b: 1, a: { d: 1, c: 2 } });
    const second = await saveOverrides({ a: { c: 2, d: 1 }, b: 1 });
    expect(second).toBe(first);
    expect(first.indexOf('"a"')).toBeLessThan(first.indexOf('"b"'));
    expect(first).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });

  it('requires the token and refuses foreign Origin, foreign Host and wrong methods', async () => {
    const { url } = await setup();
    const headers = { 'content-type': 'application/json' };
    expect((await fetch(endpoint(url), { headers })).status).toBe(401);
    expect((await fetch(endpoint(url), { method: 'PUT', headers, body: body([]) })).status).toBe(
      401,
    );
    expect((await fetch(endpoint(url), { method: 'DELETE' })).status).toBe(401);
    expect(
      (await fetch(endpoint(url), { headers: { ...json, Origin: 'http://evil.local' } })).status,
    ).toBe(403);
    expect(
      (
        await fetch(endpoint(url), {
          method: 'PUT',
          headers: { ...json, Origin: 'http://evil.local' },
          body: body([]),
        })
      ).status,
    ).toBe(403);
    expect((await fetch(endpoint(url), { method: 'OPTIONS' })).status).toBe(403);
    const post = await fetch(endpoint(url), { method: 'POST', headers: json, body: '{}' });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD, PUT, DELETE');
    const rebound = await new Promise<number>((resolve, reject) => {
      const { port, pathname, search } = new URL(endpoint(url));
      httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: pathname + search,
          headers: { ...json, Host: 'evil.test' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      )
        .on('error', reject)
        .end();
    });
    expect(rebound).toBe(403);
  });

  it('refuses traversal ids, unknown components, bad bodies and oversize bodies', async () => {
    const { url, root } = await setup();
    for (const id of ['../../etc/passwd', '..', 'cmp:src/App.tsx#Nope']) {
      const response = await fetch(endpoint(url, id), {
        method: 'PUT',
        headers: json,
        body: body([{ name: 'A', overrides: {} }]),
      });
      expect(response.status).toBe(404);
    }
    expect((await fetch(`${url}/__snoop/scenarios`, { headers: json })).status).toBe(400);
    const text = await fetch(endpoint(url), {
      method: 'PUT',
      headers: { 'x-snoop-token': 'session-token', 'content-type': 'text/plain' },
      body: body([]),
    });
    expect(text.status).toBe(415);
    const bad = await fetch(endpoint(url), { method: 'PUT', headers: json, body: '{nope' });
    expect(bad.status).toBe(400);
    const invalid = await fetch(endpoint(url), {
      method: 'PUT',
      headers: json,
      body: body([{ name: '', overrides: {} }]),
    });
    expect(invalid.status).toBe(400);
    const big = await fetch(endpoint(url), {
      method: 'PUT',
      headers: json,
      body: body([{ name: 'Big', overrides: { text: 'x'.repeat(300 * 1024) } }]),
    });
    expect(big.status).toBe(413);
    const { existsSync } = await import('node:fs');
    expect(existsSync(join(root, '.snoop'))).toBe(false);
  });

  it('requires If-Match and refuses a stale revision with 412', async () => {
    const { url } = await setup();
    const list = [{ name: 'A', overrides: {} }];
    const none = await fetch(endpoint(url), { method: 'PUT', headers: json, body: body(list) });
    expect(none.status).toBe(428);
    const first = await save(url, list);
    expect(first.status).toBe(200);
    const stale = await fetch(endpoint(url), {
      method: 'PUT',
      headers: { ...json, 'if-match': '"missing"' },
      body: body([{ name: 'B', overrides: {} }]),
    });
    expect(stale.status).toBe(412);
    expect(await (await fetch(endpoint(url), { headers: json })).json()).toMatchObject({
      scenarios: list,
    });
  });

  it('reports an unreadable file, refuses to overwrite it, and moves it aside on request', async () => {
    const { url, root } = await setup();
    const { readdir, readFile, writeFile } = await import('node:fs/promises');
    await save(url, [{ name: 'A', overrides: {} }]);
    const directory = join(root, '.snoop', 'scenarios');
    const [file = ''] = await readdir(directory);
    const broken = '{ "version": 1, "scenarios": [ ], }';
    await writeFile(join(directory, file), broken);
    const state = (await (await fetch(endpoint(url), { headers: json })).json()) as {
      scenarios: unknown[];
      revision: string;
      unreadable: { reason: string; message: string };
    };
    expect(state.scenarios).toEqual([]);
    expect(state.unreadable.message).toBe(
      `The saved scenarios file can't be read: ${state.unreadable.reason}. Fix or move .snoop/scenarios/${file} to save new scenarios.`,
    );
    const refused = await save(url, [{ name: 'B', overrides: {} }]);
    expect(refused.status).toBe(409);
    const deleteUnreadable = (query = '') =>
      fetch(`${endpoint(url)}${query}`, {
        method: 'DELETE',
        headers: { ...json, 'if-match': `"${state.revision}"` },
      });
    expect((await deleteUnreadable()).status).toBe(409);
    expect(await readFile(join(directory, file), 'utf8')).toBe(broken);
    expect(await readFile(join(directory, file), 'utf8')).toBe(broken);
    const moved = await save(url, [{ name: 'B', overrides: {} }], { moveAside: true });
    expect(moved.status).toBe(200);
    expect((await readdir(directory)).sort()).toEqual([file, `${file}.invalid-1.json`].sort());
    expect(await readFile(join(directory, `${file}.invalid-1.json`), 'utf8')).toBe(broken);
  });

  it('deletes a saved file for a component that is no longer in the manifest', async () => {
    const { url, root } = await setup();
    const { readdir } = await import('node:fs/promises');
    const { readScenarios, scenarioFileName, writeScenarios } =
      await import('../../src/server/scenarios.js');
    const gone = 'cmp:src/Gone.tsx#Gone';
    await writeScenarios(root, gone, [{ name: 'A', overrides: {} }], { ifMatch: 'missing' });
    expect(await readdir(join(root, '.snoop', 'scenarios'))).toEqual([scenarioFileName(gone)]);
    const missing = await fetch(endpoint(url, 'cmp:src/Never.tsx#Never'), {
      method: 'DELETE',
      headers: { ...json, 'if-match': '"missing"' },
    });
    expect(missing.status).toBe(404);
    const removed = await fetch(endpoint(url, gone), {
      method: 'DELETE',
      headers: { ...json, 'if-match': `"${(await readScenarios(root, gone)).revision}"` },
    });
    expect(removed.status).toBe(200);
    expect(await readdir(join(root, '.snoop', 'scenarios'))).toEqual([]);
    const traversal = await fetch(endpoint(url, '../../etc/passwd'), {
      method: 'DELETE',
      headers: { ...json, 'if-match': '"missing"' },
    });
    expect(traversal.status).toBe(404);
  });

  it('answers 400, not 500, for deep nesting and __proto__ keys', async () => {
    const { url } = await setup();
    const revision = await revisionOf(url);
    const put = (text: string) =>
      fetch(endpoint(url), {
        method: 'PUT',
        headers: { ...json, 'if-match': `"${revision}"` },
        body: text,
      });
    const depth = 5000;
    const nested = `${'['.repeat(depth)}1${']'.repeat(depth)}`;
    const deep = await put(`{"scenarios":[{"name":"A","overrides":{"x":${nested}}}]}`);
    expect(deep.status).toBe(400);
    expect(((await deep.json()) as { error: string }).error).toMatch(/nested/);
    const proto = await put('{"scenarios":[{"name":"A","overrides":{"a":{"__proto__":{"x":1}}}}]}');
    expect(proto.status).toBe(400);
    expect(((await proto.json()) as { error: string }).error).toMatch(/__proto__/);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('survives 20 parallel saves for 15 rounds with a valid final file', async () => {
    const { url, root } = await setup();
    const { readdir, readFile } = await import('node:fs/promises');
    const directory = join(root, '.snoop', 'scenarios');
    for (let round = 0; round < 15; round += 1) {
      const revision = await revisionOf(url);
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          fetch(endpoint(url), {
            method: 'PUT',
            headers: { ...json, 'if-match': `"${revision}"` },
            body: body([
              {
                name: `r${round}-${index}`,
                overrides: { pad: 'x'.repeat(500 + 3000 * (index % 5)) },
              },
            ]),
          }),
        ),
      );
      const statuses = results.map((response) => response.status);
      // Exactly one writer wins the revision; the rest are told it changed.
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(statuses.every((status) => status === 200 || status === 412)).toBe(true);
      const files = await readdir(directory);
      expect(files).toHaveLength(1);
      JSON.parse(await readFile(join(directory, files[0] ?? ''), 'utf8'));
    }
  });
});
