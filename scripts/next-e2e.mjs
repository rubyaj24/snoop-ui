import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appDir = join(root, 'examples/demo-next');
// `ws` is a dependency of @snoopui/core, not of the workspace root.
const { WebSocket } = createRequire(join(root, 'packages/core/package.json'))('ws');
const appPort = Number(process.env.SNOOP_NEXT_APP_PORT ?? 3210);
const snoopPort = Number(process.env.SNOOP_PORT ?? 4123);
const turbo = process.argv.includes('--turbo');
const mode = turbo ? 'Turbopack' : 'webpack';

if (!existsSync(join(root, 'packages/adapter-next/dist/loader.cjs'))) {
  console.error('Build the packages before running the Next e2e: pnpm build');
  process.exit(1);
}

rmSync(join(appDir, '.next'), { recursive: true, force: true });

const child = spawn(
  'pnpm',
  ['exec', 'next', 'dev', '--port', String(appPort), ...(turbo ? ['--turbo'] : [])],
  {
    cwd: appDir,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(appPort),
      SNOOP_PORT: String(snoopPort),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  },
);

const logs = [];
child.stdout.on('data', (chunk) => logs.push(String(chunk)));
child.stderr.on('data', (chunk) => logs.push(String(chunk)));

const appBase = `http://127.0.0.1:${appPort}`;
const snoopBase = `http://127.0.0.1:${snoopPort}`;
let socket;

try {
  await waitForHttp(`${appBase}/`, 60_000);

  const html = await (await fetch(`${appBase}/`)).text();
  const tags = [...html.matchAll(/data-snoop-src="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(tags.length >= 10, `Expected tagged JSX in ${mode} HTML, found ${tags.length}`);
  assert.ok(
    tags.some((tag) => tag.startsWith('src/app/layout.tsx:')),
    `Server layout was not tagged under ${mode}: ${tags.slice(0, 3).join(', ')}`,
  );

  // Same-origin proxy: the dashboard, API and agent are served from the app origin.
  const proxied = `http://localhost:${appPort}`;
  const proxiedDashboard = await fetch(`${proxied}/ui/`);
  assert.equal(proxiedDashboard.status, 200, 'The proxied dashboard did not load');
  assert.match(await proxiedDashboard.text(), /<div id="app"><\/div>/);
  const proxiedSession = await (await fetch(`${proxied}/__snoop/session`)).json();
  assert.ok(proxiedSession.token.length > 0, 'The proxied session has no token');
  const proxiedAgent = await fetch(`${proxied}/__snoop/agent.js`);
  assert.equal(proxiedAgent.status, 200, 'The proxied agent did not load');
  assert.match(
    html,
    /src="\/__snoop\/agent\.js"/,
    'The layout does not load the agent from its own origin',
  );
  const spa = await fetch(`${proxied}/ui/usage`);
  assert.equal(spa.status, 200, 'The dashboard SPA fallback did not answer /ui/usage');

  // A foreign Host must not be proxied to the Snoop server.
  // fetch() cannot override Host, so use a raw request.
  for (const path of ['/__snoop/session', '/ui']) {
    const status = await rawStatus(appPort, path, 'evil.example');
    assert.equal(status, 404, `A foreign Host got ${status} for ${path}, expected 404 from Next`);
  }

  const dashboard = await fetch(`${snoopBase}/ui/`);
  assert.equal(dashboard.status, 200, 'The Snoop dashboard did not load');
  const dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /<div id="app"><\/div>/);
  assert.match(dashboardHtml, /Snoop/);

  const assetPath = /src="(\/__snoop\/assets\/[^"]+\.js)"/.exec(dashboardHtml)?.[1];
  assert.ok(assetPath, 'The dashboard HTML does not reference a built client asset');
  const asset = await fetch(`${snoopBase}${assetPath}`);
  assert.equal(asset.status, 200, 'The dashboard client asset did not load');

  const session = await (await fetch(`${snoopBase}/__snoop/session`)).json();
  assert.equal(session.basePath, '/ui');
  assert.equal(session.canvas, false, 'The Next adapter should fall back to the app inspector');
  assert.ok(session.token.length > 0);

  const styles = await fetch(`${snoopBase}/__snoop/styles`);
  assert.equal(styles.status, 200, 'The style index did not load');

  await waitForStatus(snoopBase, 30_000);
  const manifest = await (await fetch(`${snoopBase}/__snoop/manifest`)).json();
  const names = new Set(manifest.nodes.map((node) => node.name));

  for (const expected of [
    'Home',
    'RootLayout',
    'Layout',
    'Card',
    'Button',
    'Badge',
    'Stat',
    'PostCard',
  ]) {
    assert.ok(names.has(expected), `The manifest is missing ${expected}`);
  }

  assert.equal(manifest.errors.length, 0, 'The demo scan reported source errors');

  // Workbench data contract: a component with a source location and usage
  // sites, plus the diagnostics, tests, and capabilities APIs the UI reads.
  const withLoc = manifest.nodes.find((node) => node.name === 'Button');
  assert.ok(withLoc?.loc?.start?.line > 0, 'Button has no source location');
  const sites = (manifest.usageSites ?? []).filter((site) => site.target === withLoc.id);
  assert.ok(sites.length > 0, 'Button has no recorded usage sites');
  for (const site of sites) {
    assert.ok(site.file && site.line > 0 && site.col > 0, 'A usage site is missing its location');
  }

  const diagnostics = await (await fetch(`${snoopBase}/__snoop/diagnostics`)).json();
  assert.ok(Array.isArray(diagnostics.diagnostics), 'The diagnostics API returned no list');

  const testsResponse = await fetch(
    `${snoopBase}/__snoop/tests?component=${encodeURIComponent(withLoc.id)}`,
    { headers: { 'x-snoop-token': session.token } },
  );
  assert.equal(testsResponse.status, 200, 'The tests API did not answer');
  const tests = await testsResponse.json();
  assert.equal(tests.componentId, withLoc.id);
  assert.ok(Array.isArray(tests.diagnostics) && Array.isArray(tests.tests));

  const caps = session.capabilities;
  assert.ok(caps, 'The session does not report capabilities');
  assert.equal(caps.framework, 'next');
  assert.ok(typeof caps.react === 'string' && caps.react.length > 0, 'React was not detected');
  assert.ok('testRunner' in caps, 'The session capabilities omit testRunner');

  // The WebSocket bridge also works through the app origin (Next upgrade proxy).
  const proxiedSocket = new WebSocket(
    `ws://localhost:${appPort}/__snoop/ws?token=${proxiedSession.token}`,
    { headers: { Origin: proxied } },
  );
  const proxiedInbox = createInbox(proxiedSocket);
  await waitForOpen(proxiedSocket);
  assert.equal((await proxiedInbox.next()).type, 'snapshot');
  proxiedSocket.close();

  socket = new WebSocket(`${snoopBase.replace('http', 'ws')}/__snoop/ws?token=${session.token}`, {
    headers: { Origin: `http://127.0.0.1:${appPort}` },
  });
  const inbox = createInbox(socket);
  await waitForOpen(socket);

  const initial = await inbox.next();
  assert.equal(initial.type, 'snapshot');
  assert.equal(initial.snapshot.status, 'ready');

  socket.send(JSON.stringify({ type: 'ping' }));
  assert.deepEqual(await inbox.next(), { type: 'pong' });

  console.log(
    `Next ${mode} e2e passed: ${tags.length} source tags, dashboard, manifest, styles, and WebSocket bridge are live.`,
  );
} catch (error) {
  process.stderr.write(`\n--- next dev (${mode}) output ---\n${logs.join('')}\n`);
  throw error;
} finally {
  socket?.close();
  await stopChild(child);
}

async function waitForHttp(url, timeout) {
  const deadline = Date.now() + timeout;
  let lastError;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      lastError = new Error(`${url} returned ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }

  throw new Error(`Timed out waiting for ${url}: ${lastError?.message ?? 'no response'}`);
}

async function waitForStatus(base, timeout) {
  const deadline = Date.now() + timeout;
  let status;

  while (Date.now() < deadline) {
    status = await (await fetch(`${base}/__snoop/status`)).json();
    if (status.status === 'ready') return;
    if (status.status === 'error') throw new Error(`Scan failed: ${status.error}`);
    await delay(100);
  }

  throw new Error(`The initial scan did not finish: ${JSON.stringify(status)}`);
}

function rawStatus(port, path, host) {
  return new Promise((resolveStatus, rejectStatus) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { Host: host } }, (res) => {
      res.resume();
      resolveStatus(res.statusCode);
    });
    req.on('error', rejectStatus);
    req.end();
  });
}

function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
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

function stopChild(proc) {
  if (!proc.pid) return Promise.resolve();

  return new Promise((resolveStop) => {
    const timer = setTimeout(() => {
      try {
        process.kill(-proc.pid, 'SIGKILL');
      } catch {
        // The process group is already gone.
      }
      resolveStop();
    }, 5_000);

    proc.once('exit', () => {
      clearTimeout(timer);
      resolveStop();
    });

    try {
      process.kill(-proc.pid, 'SIGTERM');
    } catch {
      clearTimeout(timer);
      resolveStop();
    }
  });
}
