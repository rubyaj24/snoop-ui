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
import { runMeasuredRules } from '../../src/rules/index.js';
import { ConfigSchema } from '../../src/schema/config.js';

type MiddlewareService = Pick<
  ScanService,
  | 'getSnapshot'
  | 'getStyles'
  | 'getDiagnostics'
  | 'token'
  | 'getMeasuredDiagnostics'
  | 'getVisibleDiagnostics'
  | 'getBaselinedCount'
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
    visibleDiagnostics: [],
    baselinedCount: 0,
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
    getVisibleDiagnostics: () => [],
    getBaselinedCount: () => 0,
    getMeasuredDiagnostics: (elements: readonly unknown[]) =>
      runMeasuredRules({
        manifest: snapshot.manifest,
        styleIndex: {
          ...emptyStyleIndex(),
          tokens: { '--space-1': '4px' },
          rules: [],
        },
        config: ConfigSchema.parse({}),
        measuredElements: elements as readonly unknown[],
      }).diagnostics,
  };
}

async function start(
  clientDir: string,
  service: MiddlewareService,
  canvas?: boolean,
): Promise<{ url: string; serverHost: string }> {
  const middleware: ReturnType<typeof createSnoopMiddleware>;
  await new Promise<void>((resolve, reject) => {
    server = createServer((req, res) => {
      if (!middleware) {
        res.statusCode = 500;
        res.end('Middleware not ready');
        return;
      }
      middleware(req, res, () => {
        res.statusCode = 404;
        res.end('Not found');
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server!.address() as AddressInfo;
  const serverHost = `127.0.0.1:${address.port}`;

  middleware = createSnoopMiddleware({ service, clientDir, serverHost, canvas });
  return { url: `http://${serverHost}`, serverHost };
}

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server!.close(() => resolve());
    });
    server = undefined;
  }
  for (const dir of temporaryDirectories) {
    await rm(dir, { recursive: true, force: true });
  }
  temporaryDirectories.length = 0;
});

describe('createSnoopMiddleware', () => {
  it('serves the dashboard at the default base path', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());
    const response = await fetch(`${url}/ui/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const html = await response.text();
    expect(html).toContain('<title>Snoop</title>');
  });

  it('exposes the session, manifest, status, and health endpoints', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());

    const session = await fetch(`${url}/__snoop/session`);
    const sessionBody = await session.json();
    expect(sessionBody).toMatchObject({
      token: 'session-token',
      basePath: '/ui',
      appUrl: '/',
      canvas: false,
      sweep: { routes: [], maxRoutes: 20, settleMs: 800 },
    });
    expect(sessionBody.capabilities).toBeDefined();
    expect(sessionBody.capabilities.framework).toBe('unknown');
    expect(sessionBody.capabilities.react).toBeDefined();
    expect(sessionBody.capabilities.tailwind).toBeDefined();
    expect(sessionBody.capabilities.testRunner).toBeDefined();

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
      baselinedCount: 0,
    });

    const styles = await fetch(`${url}/__snoop/styles`);
    expect(styles.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await styles.json()).toMatchObject({
      version: 1,
      tokens: { '--space-1': '4px' },
    });

    const diagnostics = await fetch(`${url}/__snoop/diagnostics`);
    expect(diagnostics.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await diagnostics.json()).toMatchObject({
      version: 1,
      diagnostics: [],
      baselinedCount: 0,
    });

    const health = await fetch(`${url}/__snoop/health`);
    expect(await health.json()).toEqual({ ok: true });
  });

  it('advertises isolated canvas support when the adapter provides it', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService(), true);

    const session = await fetch(`${url}/__snoop/session`);
    expect(await session.json()).toMatchObject({ canvas: true });
  });

  it('returns 404 for unknown API paths', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());
    const response = await fetch(`${url}/__snoop/unknown`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });

  it('falls through for non-Snoop paths', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());
    const response = await fetch(`${url}/other`);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('Not found');
  });

  it('requires valid session token for measured requests', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-snoop-token': 'wrong-token',
      },
      body: JSON.stringify({ route: '/', elements: [] }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Missing or invalid session token' });
  });

  it.skip('runs measured rules and returns diagnostics', async () => {
    clientDir = await createClientDir();
    const { url } = await start(clientDir, createService());
    const elements = [
      {
        src: 'src/App.tsx:10:5',
        tag: 'div',
        rect: { x: 0, y: 0, width: 100, height: 50 },
        style: { display: 'flex', 'background-color': '#fff' },
      },
    ];
    const response = await fetch(`${url}/__snoop/measured`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-snoop-token': 'session-token',
      },
      body: JSON.stringify({ route: '/', elements }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.route).toBe('/');
    expect(Array.isArray(body.diagnostics)).toBe(true);
  });
});
