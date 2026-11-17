import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSnoopMiddleware,
  emptyManifest,
  emptyStyleIndex,
  emptyDiagnostics,
  type ScanService,
  type ScanSnapshot,
} from '../../src/server/index.js';

type MiddlewareService = Pick<
  ScanService,
  'getSnapshot' | 'getStyles' | 'getDiagnostics' | 'token'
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

  it('serves dashboard assets from the API prefix', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const response = await fetch(`${url}/__snoop/assets/app.js`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(await response.text()).toContain('dashboard');
  });

  it('exposes the session, manifest, status, and health endpoints', async () => {
    clientDir = await createClientDir();
    const url = await start();

    const session = await fetch(`${url}/__snoop/session`);
    expect(await session.json()).toEqual({
      token: 'session-token',
      basePath: '/ui',
      appUrl: '/',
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
    expect(await session.json()).toMatchObject({ basePath: '/inspect', appUrl: '/app' });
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
