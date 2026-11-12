import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import { snoop } from '@snoop-ui/adapter-vite/src/vite.js';

const temporaryDirectories: string[] = [];
const workspaceRoot = resolve(dirname(new URL(import.meta.url).pathname), '../..');

async function createProject(): Promise<string> {
  // The fixture lives inside the workspace so Vite can resolve React from the
  // repository's own node_modules.
  const base = join(workspaceRoot, '.tmp');
  await mkdir(base, { recursive: true });

  const directory = await mkdtemp(join(base, 'snoop-plugin-'));
  temporaryDirectories.push(directory);
  await mkdir(join(directory, 'src'), { recursive: true });
  await writeFile(
    join(directory, 'src/App.tsx'),
    'export function App() { return <main>Hello</main>; }\n',
    'utf8',
  );
  return directory;
}

async function createClientDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-plugin-client-'));
  temporaryDirectories.push(directory);
  await writeFile(
    join(directory, 'index.html'),
    '<!doctype html><html><body><div id="app">Snoop test dashboard</div></body></html>',
    'utf8',
  );
  return directory;
}

interface StatusBody {
  status: string;
  error?: string;
}

async function waitForReady(base: string): Promise<void> {
  const deadline = Date.now() + 10_000;

  while (Date.now() < deadline) {
    const response = await fetch(`${base}/__snoop/status`);
    const status = (await response.json()) as StatusBody;

    if (status.status === 'ready') {
      return;
    }

    if (status.status === 'error') {
      throw new Error(`Scan failed: ${status.error ?? 'unknown error'}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error('Timed out waiting for the initial scan');
}

interface SnapshotMessage {
  type: 'snapshot';
  snapshot: {
    status: string;
    manifest: { nodes: Array<{ name: string }> };
  };
}

function waitForSnapshot(
  socket: WebSocket,
  predicate: (message: SnapshotMessage) => boolean,
  timeout = 10_000,
): Promise<SnapshotMessage['snapshot']> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('Timed out waiting for a matching snapshot'));
    }, timeout);

    function onMessage(data: unknown): void {
      let message: unknown;

      try {
        message = JSON.parse(String(data));
      } catch {
        return;
      }

      if (
        typeof message !== 'object' ||
        message === null ||
        (message as { type?: unknown }).type !== 'snapshot'
      ) {
        return;
      }

      const snapshotMessage = message as SnapshotMessage;

      if (predicate(snapshotMessage)) {
        clearTimeout(timer);
        socket.off('message', onMessage);
        resolve(snapshotMessage.snapshot);
      }
    }

    socket.on('message', onMessage);
  });
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('vite plugin skeleton', () => {
  it('is a dev-only plugin with the expected name', () => {
    const plugin = snoop();

    expect(plugin.name).toBe('snoop-ui');
    expect(plugin.apply).toBe('serve');
  });

  it('accepts dashboard overrides', () => {
    const plugin = snoop({ basePath: '/__inspect', appUrl: '/app' });

    expect(plugin.name).toBe('snoop-ui');
  });
});

describe('vite plugin dev server', () => {
  it('serves the dashboard, manifest API, and live updates', async () => {
    const root = await createProject();
    const clientDir = await createClientDir();
    let server: ViteDevServer | undefined;
    let socket: WebSocket | undefined;

    try {
      server = await createServer({
        root,
        configFile: false,
        logLevel: 'silent',
        server: { host: '127.0.0.1', port: 0 },
        plugins: [snoop({ clientDir })],
      });

      await server.listen();

      const address = server.httpServer?.address() as AddressInfo;
      const base = `http://127.0.0.1:${address.port}`;

      const dashboard = await fetch(`${base}/ui`);
      expect(dashboard.status).toBe(200);
      expect(await dashboard.text()).toContain('Snoop test dashboard');

      const session = (await (await fetch(`${base}/__snoop/session`)).json()) as {
        token: string;
        basePath: string;
      };
      expect(session.basePath).toBe('/ui');

      await waitForReady(base);

      const manifest = (await (await fetch(`${base}/__snoop/manifest`)).json()) as {
        nodes: Array<{ name: string }>;
      };
      expect(manifest.nodes.map((node) => node.name)).toContain('App');

      const initialSnapshotPromise = (() => {
        const wsUrl = `${base.replace('http', 'ws')}/__snoop/ws?token=${session.token}`;
        const candidate = new WebSocket(wsUrl);
        socket = candidate;
        const snapshot = waitForSnapshot(
          candidate,
          (message) => message.snapshot.status === 'ready',
        );

        return new Promise<SnapshotMessage['snapshot']>((resolve, reject) => {
          candidate.once('open', () => resolve(snapshot));
          candidate.once('error', reject);
        });
      })();

      const socketSnapshot = await initialSnapshotPromise;

      expect(socketSnapshot.manifest.nodes.map((node) => node.name)).toContain('App');

      await writeFile(
        join(root, 'src/Extra.tsx'),
        'export function Extra() { return <span>Extra</span>; }\n',
        'utf8',
      );

      const updated = await waitForSnapshot(socket, (message) =>
        message.snapshot.manifest.nodes.some((node) => node.name === 'Extra'),
      );
      expect(updated.manifest.nodes.map((node) => node.name)).toEqual(
        expect.arrayContaining(['App', 'Extra']),
      );

      const transformed = await server.transformRequest('/src/App.tsx');
      expect(transformed?.code).toContain('data-snoop-src');
      expect(transformed?.code).toContain('src/App.tsx:1:32');

      const resolved = await server.pluginContainer.resolveId('virtual:snoop-agent');
      expect(resolved?.id).toContain('snoop-agent');

      const agentModule = await server.pluginContainer.load(resolved?.id ?? '');
      expect(typeof agentModule).toBe('string');
      expect(String(agentModule)).toContain('snoop');

      const html = await server.transformIndexHtml(
        '/index.html',
        '<!doctype html><html><head></head><body></body></html>',
      );

      // Vite rewrites the injected inline module into a proxied module, which
      // is what makes the virtual agent resolve in the browser.
      expect(html).toContain('html-proxy');

      const proxyUrl = /src="([^"]*html-proxy[^"]*)"/.exec(html)?.[1];
      expect(proxyUrl).toBeDefined();

      const proxy = await fetch(`${base}${String(proxyUrl).replace(/&(amp);/g, '&')}`);
      expect(await proxy.text()).toContain('virtual:snoop-agent');
    } finally {
      socket?.close();
      await server?.close();
    }
  }, 20_000);
});
