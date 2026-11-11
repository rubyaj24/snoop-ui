import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { WebSocket } from 'ws';

const root = resolve(import.meta.dirname, '..');
const demoRoot = join(root, 'examples/demo-modern');

if (!existsSync(join(root, 'dist/client/index.html')) || !existsSync(join(root, 'dist/vite.js'))) {
  console.error('Build the package before running the quickstart e2e: pnpm build');
  process.exit(1);
}

const server = await createServer({
  root: demoRoot,
  configFile: join(demoRoot, 'vite.config.ts'),
  logLevel: 'error',
  server: {
    host: '127.0.0.1',
    port: 0,
  },
});

let socket;

try {
  await server.listen();

  const address = server.httpServer?.address();
  assert.ok(address && typeof address === 'object', 'Vite did not expose a TCP address');
  const base = `http://127.0.0.1:${address.port}`;

  const app = await fetch(`${base}/`);
  assert.equal(app.status, 200, 'The demo app did not load');
  assert.match(await app.text(), /<div id="root"><\/div>|id="root"/);

  const dashboard = await fetch(`${base}/ui`);
  assert.equal(dashboard.status, 200, 'The dashboard did not load');
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /<div id="app"><\/div>/);
  assert.match(dashboardHtml, /Snoop/);

  const assetPath = /src="(\/__snoop\/assets\/[^"]+\.js)"/.exec(dashboardHtml)?.[1];
  assert.ok(assetPath, 'The dashboard HTML does not reference a built client asset');
  const asset = await fetch(`${base}${assetPath}`);
  assert.equal(asset.status, 200, 'The dashboard client asset did not load');
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);

  const sessionResponse = await fetch(`${base}/__snoop/session`);
  assert.equal(sessionResponse.status, 200);
  const session = await sessionResponse.json();
  assert.equal(session.basePath, '/ui');
  assert.equal(session.appUrl, '/');
  assert.ok(typeof session.token === 'string' && session.token.length > 0);

  const deadline = Date.now() + 20_000;
  let status;

  while (Date.now() < deadline) {
    const response = await fetch(`${base}/__snoop/status`);
    status = await response.json();

    if (status.status === 'ready') {
      break;
    }

    if (status.status === 'error') {
      throw new Error(`Scan failed: ${status.error}`);
    }

    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }

  assert.equal(status?.status, 'ready', 'The initial scan did not finish');

  const manifestResponse = await fetch(`${base}/__snoop/manifest`);
  assert.equal(manifestResponse.status, 200);
  const manifest = await manifestResponse.json();
  const names = new Set(manifest.nodes.map((node) => node.name));

  for (const expected of ['App', 'Layout', 'Card', 'Button', 'Badge', 'Stat']) {
    assert.ok(names.has(expected), `The manifest is missing ${expected}`);
  }

  assert.ok(manifest.errors.length === 0, 'The demo scan reported source errors');

  socket = new WebSocket(`ws://127.0.0.1:${address.port}/__snoop/ws?token=${session.token}`, {
    headers: { Origin: base },
  });
  const inbox = createInbox(socket);
  await waitForOpen(socket);

  const initial = await inbox.next();
  assert.equal(initial.type, 'snapshot');
  assert.equal(initial.snapshot.status, 'ready');
  assert.ok(initial.snapshot.manifest.nodes.length >= 6);

  socket.send(JSON.stringify({ type: 'ping' }));
  assert.deepEqual(await inbox.next(), { type: 'pong' });

  socket.send(JSON.stringify({ type: 'refresh' }));
  const refreshed = await inbox.next();
  assert.equal(refreshed.type, 'snapshot');
  assert.equal(refreshed.snapshot.status, 'scanning');

  console.log('Quickstart e2e passed: dashboard, manifest API, and WebSocket bridge are live.');
} finally {
  socket?.close();
  await server.close();
}

function waitForOpen(client) {
  return new Promise((resolveOpen, rejectOpen) => {
    client.once('open', () => resolveOpen());
    client.once('error', rejectOpen);
  });
}

function createInbox(client) {
  const queue = [];
  const waiters = [];

  client.on('message', (data) => {
    let message;

    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }

    const waiter = waiters.shift();

    if (waiter) {
      waiter(message);
    } else {
      queue.push(message);
    }
  });

  return {
    next() {
      const queued = queue.shift();

      if (queued) {
        return Promise.resolve(queued);
      }

      return new Promise((resolveMessage, rejectMessage) => {
        const timer = setTimeout(
          () => rejectMessage(new Error('Timed out waiting for a WebSocket message')),
          5_000,
        );

        waiters.push((message) => {
          clearTimeout(timer);
          resolveMessage(message);
        });
      });
    },
  };
}
