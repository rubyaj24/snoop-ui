import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import {
  createSnoopWebSocket,
  emptyManifest,
  emptyStyleIndex,
  emptyDiagnostics,
  type ScanService,
  type ScanSnapshot,
  type SnoopWebSocketBridge,
} from '../../src/server/index.js';

let server: Server | undefined;
let bridge: SnoopWebSocketBridge | undefined;

type Message = Record<string, unknown>;

interface FakeService extends ScanService {
  push(snapshot: ScanSnapshot): void;
}

function createFakeService(): FakeService {
  let snapshot: ScanSnapshot = {
    status: 'ready',
    manifest: emptyManifest(),
    diagnostics: emptyDiagnostics(),
    updatedAt: 1,
  };
  const listeners = new Set<(value: ScanSnapshot) => void>();

  return {
    token: 'bridge-token',
    getSnapshot: () => snapshot,
    getStyles: () => emptyStyleIndex(),
    getDiagnostics: () => emptyDiagnostics(),
    getMeasuredDiagnostics: () => [],
    refresh: async () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
    },
    push(next) {
      snapshot = next;
      for (const listener of listeners) {
        listener(next);
      }
    },
  };
}

async function startBridge(
  service: ScanService,
  extra: { allowedOrigins?: string[] } = {},
): Promise<{ base: string; url: string }> {
  server = createServer((_req, res) => {
    res.statusCode = 404;
    res.end('not snoop');
  });
  bridge = createSnoopWebSocket({ service, ...extra });

  server.on('upgrade', (req, socket, head) => {
    bridge?.handleUpgrade(req, socket, head);
  });

  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;

  return {
    base: `http://127.0.0.1:${address.port}`,
    url: `ws://127.0.0.1:${address.port}/__snoop/ws?token=bridge-token`,
  };
}

function createInbox(socket: WebSocket) {
  const queue: Message[] = [];
  const waiters: Array<(value: Message) => void> = [];

  socket.on('message', (data) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(data));
    } catch {
      return;
    }

    if (typeof parsed !== 'object' || parsed === null) {
      return;
    }

    const message = parsed as Message;
    const waiter = waiters.shift();

    if (waiter) {
      waiter(message);
    } else {
      queue.push(message);
    }
  });

  return {
    next(): Promise<Message> {
      const queued = queue.shift();
      if (queued) {
        return Promise.resolve(queued);
      }

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for a message')), 3000);
        waiters.push((message) => {
          clearTimeout(timer);
          resolve(message);
        });
      });
    },
  };
}

async function openSocket(
  url: string,
  origin?: string,
): Promise<{ socket: WebSocket; inbox: ReturnType<typeof createInbox> }> {
  const options = origin ? { headers: { Origin: origin } } : undefined;
  const socket = new WebSocket(url, options);
  const inbox = createInbox(socket);

  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('unexpected-response', (_req, res) => {
      reject(new Error(`Upgrade rejected with ${res.statusCode}`));
    });
    socket.once('error', reject);
  });

  return { socket, inbox };
}

function rejectionStatus(url: string, origin?: string): Promise<number> {
  const options = origin ? { headers: { Origin: origin } } : undefined;
  const socket = new WebSocket(url, options);

  return new Promise((resolve, reject) => {
    socket.once('unexpected-response', (_req, res) => {
      resolve(res.statusCode ?? 0);
    });
    socket.once('open', () => reject(new Error('Upgrade unexpectedly succeeded')));
    socket.once('error', reject);
  });
}

afterEach(async () => {
  bridge?.close();
  bridge = undefined;

  await new Promise<void>((resolve) => {
    if (!server) {
      resolve();
      return;
    }

    server.close(() => resolve());
    server.closeAllConnections();
  });
  server = undefined;
});

describe('createSnoopWebSocket', () => {
  it('sends the current snapshot when a client connects', async () => {
    const service = createFakeService();
    service.push({
      status: 'ready',
      manifest: {
        ...emptyManifest(),
        nodes: [
          {
            id: 'cmp:src/App.tsx#App',
            kind: 'component',
            name: 'App',
            file: 'src/App.tsx',
            props: [],
          },
        ],
      },
      diagnostics: emptyDiagnostics(),
      updatedAt: 42,
    });
    const { base, url } = await startBridge(service);
    const { socket, inbox } = await openSocket(url, base);

    const message = await inbox.next();

    expect(message.type).toBe('snapshot');
    expect(message.snapshot).toMatchObject({
      status: 'ready',
      updatedAt: 42,
      manifest: { nodes: [{ name: 'App' }] },
    });

    socket.close();
  });

  it('broadcasts snapshots to connected clients', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const { socket, inbox } = await openSocket(url);

    await inbox.next();

    service.push({
      status: 'scanning',
      manifest: emptyManifest(),
      diagnostics: emptyDiagnostics(),
      updatedAt: 99,
    });

    const message = await inbox.next();
    expect(message).toMatchObject({
      type: 'snapshot',
      snapshot: { status: 'scanning', updatedAt: 99 },
    });

    socket.close();
  });

  it('answers ping and runs refresh requests', async () => {
    const service = createFakeService();
    let refreshed = 0;
    service.refresh = async () => {
      refreshed += 1;
      return service.getSnapshot();
    };

    const { url } = await startBridge(service);
    const { socket, inbox } = await openSocket(url);

    await inbox.next();

    socket.send(JSON.stringify({ type: 'ping' }));
    await expect(inbox.next()).resolves.toEqual({ type: 'pong' });

    socket.send(JSON.stringify({ type: 'refresh' }));
    await vi.waitFor(() => expect(refreshed).toBe(1));

    socket.close();
  });

  it('ignores malformed messages', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const { socket, inbox } = await openSocket(url);

    await inbox.next();
    socket.send('not json');
    socket.send(JSON.stringify({ type: 'unknown' }));

    socket.send(JSON.stringify({ type: 'ping' }));
    await expect(inbox.next()).resolves.toEqual({ type: 'pong' });

    socket.close();
  });

  it('rejects a mismatched origin', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);

    await expect(rejectionStatus(url, 'http://evil.example')).resolves.toBe(403);
  });

  it('accepts a listed app origin with a valid token', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service, { allowedOrigins: ['http://localhost:3000'] });
    const { socket, inbox } = await openSocket(url, 'http://localhost:3000');

    await expect(inbox.next()).resolves.toMatchObject({ type: 'snapshot' });
    socket.close();
  });

  it('rejects an unlisted origin even when others are allowed', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service, { allowedOrigins: ['http://localhost:3000'] });

    await expect(rejectionStatus(url, 'http://localhost:3001')).resolves.toBe(403);
  });

  it('still rejects a bad token from a listed origin', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service, { allowedOrigins: ['http://localhost:3000'] });

    await expect(
      rejectionStatus(url.replace('bridge-token', 'wrong'), 'http://localhost:3000'),
    ).resolves.toBe(401);
  });

  it('rejects a forged X-Forwarded-Host from an unlisted origin', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service, { allowedOrigins: ['http://localhost:3000'] });
    const socket = new WebSocket(url, {
      headers: { Origin: 'http://evil.example', 'X-Forwarded-Host': 'evil.example' },
    });

    const status = await new Promise<number>((resolve, reject) => {
      socket.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
      socket.once('open', () => reject(new Error('Upgrade unexpectedly succeeded')));
      socket.once('error', reject);
    });
    expect(status).toBe(403);
  });

  it('accepts a proxied upgrade from the listed app origin', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service, { allowedOrigins: ['http://localhost:3000'] });
    const socket = new WebSocket(url, {
      headers: { Origin: 'http://localhost:3000', 'X-Forwarded-Host': 'localhost:3000' },
    });
    const inbox = createInbox(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });

    await expect(inbox.next()).resolves.toMatchObject({ type: 'snapshot' });
    socket.close();
  });

  it('rejects an invalid session token', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const invalid = url.replace('bridge-token', 'wrong-token');

    await expect(rejectionStatus(invalid)).resolves.toBe(401);
  });

  it('accepts native clients without an Origin header', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const { socket, inbox } = await openSocket(url);

    await expect(inbox.next()).resolves.toMatchObject({ type: 'snapshot' });
    socket.close();
  });

  it('relays dashboard messages to agents only', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const dashboard = await openSocket(url);
    const agent = await openSocket(`${url}&role=agent`);

    await dashboard.inbox.next();
    await agent.inbox.next();

    dashboard.socket.send(
      JSON.stringify({ type: 'relay', payload: { kind: 'inspect', enabled: true } }),
    );

    await expect(agent.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'inspect', enabled: true },
    });

    dashboard.socket.close();
    agent.socket.close();
  });

  it('relays agent messages to dashboards only', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const dashboard = await openSocket(url);
    const agent = await openSocket(`${url}&role=agent`);

    await dashboard.inbox.next();
    await agent.inbox.next();
    // The dashboard is told that an agent connected.
    await dashboard.inbox.next();

    agent.socket.send(
      JSON.stringify({ type: 'relay', payload: { kind: 'click', src: 'src/App.tsx:4:5' } }),
    );

    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'click', src: 'src/App.tsx:4:5' },
    });

    dashboard.socket.close();
    agent.socket.close();
  });

  it('announces agent presence to dashboards', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const dashboard = await openSocket(url);

    await dashboard.inbox.next();

    const agent = await openSocket(`${url}&role=agent`);
    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'presence', connected: true },
    });
    expect(bridge?.agentCount()).toBe(1);

    agent.socket.close();
    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'presence', connected: false },
    });

    dashboard.socket.close();
  });

  it('announces which preview frame disconnected while other agents stay', async () => {
    const service = createFakeService();
    const { url } = await startBridge(service);
    const dashboard = await openSocket(url);
    await dashboard.inbox.next();

    const preview = await openSocket(`${url}&role=agent`);
    await preview.inbox.next();
    await dashboard.inbox.next(); // presence: connected
    const otherTab = await openSocket(`${url}&role=agent`);
    await otherTab.inbox.next();
    await dashboard.inbox.next(); // presence: connected

    preview.socket.send(
      JSON.stringify({ type: 'relay', payload: { kind: 'ready', frame: 'frame-a' } }),
    );
    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'ready', frame: 'frame-a' },
    });

    preview.socket.close();
    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'presence', connected: false, frame: 'frame-a' },
    });
    expect(bridge?.agentCount()).toBe(1);

    otherTab.socket.close();
    await expect(dashboard.inbox.next()).resolves.toEqual({
      type: 'relay',
      payload: { kind: 'presence', connected: false },
    });

    dashboard.socket.close();
  });

  it('does not let an agent trigger a rescan', async () => {
    const service = createFakeService();
    let refreshes = 0;
    service.refresh = async () => {
      refreshes += 1;
      return service.getSnapshot();
    };

    const { url } = await startBridge(service);
    const agent = await openSocket(`${url}&role=agent`);

    await agent.inbox.next();
    agent.socket.send(JSON.stringify({ type: 'refresh' }));

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(refreshes).toBe(0);

    agent.socket.close();
  });
});
