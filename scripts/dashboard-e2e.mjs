// Dashboard end-to-end checks: start a demo dev server, open /ui in headless
// Chrome and drive it like a user, over raw CDP with the existing `ws`
// dependency (no Playwright; AGENTS.md section 12).
//
//   Vite (examples/demo-vite):
//     - the Explorer lists components and the canvas renders the selection
//     - Inspect + a click on low-contrast text shows a11y/contrast in Quality
//     - a caught render error shows render/error in Quality (App view)
//   Next.js (examples/demo-next):
//     - the isolated canvas (dev-only snoop-canvas route) renders the selection
//     - Inspect + a click on a button with no name shows a11y/axe in Quality
//
// Run after `pnpm build`. Without Chrome it skips locally and fails in CI.
// `--only vite` or `--only next` runs one part; `--turbo` runs Next with Turbopack.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';

const root = resolve(import.meta.dirname, '..');
const only = process.argv.includes('--only')
  ? process.argv[process.argv.indexOf('--only') + 1]
  : undefined;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const children = [];

function fail(message) {
  throw new Error(`[dashboard-e2e] ${message}`);
}

function findChrome() {
  const candidates = [
    process.env.SNOOP_CHROME,
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes('/')) {
      if (existsSync(candidate)) return candidate;
      continue;
    }
    try {
      return execFileSync('which', [candidate], { encoding: 'utf8' }).trim();
    } catch {
      // Not on PATH.
    }
  }
  return undefined;
}

function freePort() {
  return new Promise((done, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Start a child process and resolve once its output matches `ready`. */
function start(command, args, { cwd, env, ready, timeout }) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  children.push(child);
  let log = '';
  return new Promise((done, reject) => {
    const onData = (chunk) => {
      log += chunk;
      if (ready.test(log)) done({ child, log: () => log });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => reject(new Error(`${command} exited with ${code}\n${log}`)));
    setTimeout(() => reject(new Error(`${command} did not start in time\n${log}`)), timeout);
  });
}

function stop(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

/** A minimal CDP client for one target. */
async function attach(webSocketDebuggerUrl) {
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.once('open', done);
    socket.once('error', reject);
  });
  let id = 0;
  const pending = new Map();
  socket.on('message', (data) => {
    const message = JSON.parse(String(data));
    const waiter = message.id !== undefined && pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((done, reject) => {
      id += 1;
      pending.set(id, { resolve: done, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) fail(`${result.exceptionDetails.text}: ${expression}`);
    return result.result.value;
  };
  const waitFor = async (expression, label, timeout = 20_000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await evaluate(expression).catch(() => false)) return;
      await sleep(200);
    }
    fail(`timed out waiting for ${label}`);
  };
  return { send, evaluate, waitFor, close: () => socket.close() };
}

async function startChrome(binary, profile) {
  const { child, log } = await start(
    binary,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--site-per-process',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { ready: /DevTools listening on ws:\/\/[^:]+:\d+\//, timeout: 20_000 },
  );
  const port = Number(/DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(log())[1]);
  const open = async (url) => {
    const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
      method: 'PUT',
    });
    const target = await response.json();
    const page = await attach(target.webSocketDebuggerUrl);
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    return page;
  };
  /** The CDP target of a cross-origin iframe whose URL contains `fragment`. */
  const frame = async (fragment, timeout = 90_000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = targets.find((t) => t.type === 'iframe' && t.url.includes(fragment));
      if (target) return attach(target.webSocketDebuggerUrl);
      await sleep(500);
    }
    fail(`no iframe target for ${fragment}`);
  };
  return { child, open, frame };
}

// Dashboard actions, as page expressions.
const selectComponent = (name) => `(() => {
  const row = [...document.querySelectorAll('.tree-item-select')]
    .find((b) => b.querySelector('.tree-item-text')?.textContent.trim() === ${JSON.stringify(name)});
  if (!row) return false;
  row.click();
  return true;
})()`;
const clickButtonIn = (scope, text) => `(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(`${scope} button`)})]
    .find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}));
  if (!el) return false;
  el.click();
  return true;
})()`;
const showView = (label) => `(() => {
  const el = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)});
  if (!el || el.disabled) return false;
  el.click();
  return true;
})()`;
const toolReady = (label) =>
  `(() => { const b = [...document.querySelectorAll('.toolbar-controls button')].find((b) => b.textContent.includes(${JSON.stringify(label)})); return !!b && !b.disabled; })()`;
const pressTool = (label) =>
  `[...document.querySelectorAll('.toolbar-controls button')].find((b) => b.textContent.includes(${JSON.stringify(label)})).click()`;
const inspectorHas = (text) =>
  `document.querySelector('.inspector')?.innerText.includes(${JSON.stringify(text)}) ?? false`;
const inspectorLines = (pattern) =>
  `document.querySelector('.inspector').innerText.split('\\n').filter((l) => ${pattern}.test(l)).slice(0, 3).join(' | ')`;
// Same-origin iframe access (Vite serves the app and the dashboard together).
const inFrame = (body) =>
  `(() => { const d = document.querySelector('iframe')?.contentDocument; if (!d) return false; ${body} })()`;

async function viteChecks(chrome) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const vite = await start(
    join(root, 'examples/demo-vite/node_modules/.bin/vite'),
    ['--port', String(port), '--strictPort', '--host', '127.0.0.1'],
    { cwd: join(root, 'examples/demo-vite'), ready: new RegExp(`${port}`), timeout: 30_000 },
  );
  try {
    const page = await chrome.open(`${base}/ui/`);
    await page.waitFor(
      "document.querySelectorAll('.tree-item-select').length > 3",
      'the component tree',
      30_000,
    );
    console.log('vite: the Explorer lists components');

    // Canvas renders the selection; contrast through Inspect.
    await page.waitFor(selectComponent('AccessibilityDemo'), 'selecting AccessibilityDemo');
    await page.waitFor(
      inFrame("return !!d.querySelector('[data-snoop-src]');"),
      'the canvas render',
      30_000,
    );
    console.log('vite: the canvas renders the selected component');
    await page.waitFor(toolReady('Inspect'), 'the agent to connect', 30_000);
    await page.evaluate(pressTool('Inspect'));
    await sleep(800);
    const picked = await page.evaluate(
      inFrame(`const el = [...d.querySelectorAll('[data-snoop-src]')].find((e) => d.defaultView.getComputedStyle(e).color === 'rgb(156, 163, 175)');
        if (!el) return false;
        el.dispatchEvent(new d.defaultView.MouseEvent('click', { bubbles: true, cancelable: true }));
        return el.getAttribute('data-snoop-src');`),
    );
    if (!picked) fail('no low-contrast element in the AccessibilityDemo canvas');
    await page.waitFor(clickButtonIn('.inspector', 'Quality'), 'the Quality tab');
    await page.waitFor(inspectorHas('a11y/contrast'), 'an a11y/contrast finding', 20_000);
    console.log(
      `vite: a11y/contrast in Quality (${await page.evaluate(inspectorLines('/contrast/i'))})`,
    );
    await page.evaluate(pressTool('Inspect'));

    // render/error in the App view after the demo's boundary catches an error.
    await page.waitFor(selectComponent('ErrorDemo'), 'selecting ErrorDemo');
    await page.waitFor(showView('App'), 'the App view');
    await page.waitFor(
      inFrame(
        "return [...d.querySelectorAll('button')].some((b) => b.textContent.includes('Throw Render Error'));",
      ),
      'the app with ErrorDemo',
      30_000,
    );
    await sleep(2_000);
    await page.evaluate(
      inFrame(
        "[...d.querySelectorAll('button')].find((b) => b.textContent.includes('Throw Render Error')).click(); return true;",
      ),
    );
    await page.waitFor(
      inFrame("return !!d.querySelector('[data-snoop-error-boundary][data-snoop-src]');"),
      'the error boundary fallback',
    );
    await page.waitFor(clickButtonIn('.inspector', 'Quality'), 'the Quality tab');
    await page.waitFor(inspectorHas('render/error'), 'a render/error finding', 30_000);
    console.log('vite: render/error in Quality');
    page.close();
  } catch (error) {
    console.error(`--- Vite output ---\n${vite.log().split('\n').slice(-30).join('\n')}`);
    throw error;
  } finally {
    stop(vite.child);
  }
}

async function nextChecks(chrome) {
  const appPort = await freePort();
  // The demo's layout loads the agent from the default Snoop port.
  const snoopPort = Number(process.env.SNOOP_PORT ?? 4123);
  const turbo = process.argv.includes('--turbo') ? ['--turbo'] : [];
  const next = await start('pnpm', ['exec', 'next', 'dev', '--port', String(appPort), ...turbo], {
    cwd: join(root, 'examples/demo-next'),
    env: {
      PORT: String(appPort),
      SNOOP_PORT: String(snoopPort),
      NEXT_TELEMETRY_DISABLED: '1',
    },
    ready: /Snoop UI/,
    timeout: 120_000,
  });
  try {
    // Compile the route first so the iframe load does not time out.
    await fetch(`http://localhost:${appPort}/rules/a11y`).catch(() => undefined);
    const page = await chrome.open(`http://127.0.0.1:${snoopPort}/ui/`);
    await page.waitFor(
      "document.querySelectorAll('.tree-item-select').length > 3",
      'the component tree',
      60_000,
    );

    // The Canvas view loads the app's own dev-only canvas route for the selection.
    await page.waitFor(selectComponent('Card'), 'selecting Card');
    const canvas = await chrome.frame('/snoop-canvas');
    await canvas.waitFor(
      '!!document.querySelector(\'[data-snoop-canvas-root] [data-snoop-src*="Card.tsx"]\')',
      'Card rendered in the isolated canvas',
      90_000,
    );
    const canvasText = await canvas.evaluate(
      "document.querySelector('[data-snoop-canvas-root]').innerText",
    );
    if (!canvasText.includes('Card')) fail(`the canvas rendered unexpected content: ${canvasText}`);
    console.log(`next${turbo.length ? ' (turbopack)' : ''}: the isolated canvas renders Card`);
    canvas.close();

    if (turbo.length) {
      // Known issue: under Turbopack in this pnpm workspace the Snoop server is
      // bundled (workspace links cannot be external) and cannot load
      // snoop.config.ts, so a11y/axe stays at its default 'off'. Tracked in
      // docs/PRODUCT-ROADMAP.md; the webpack run checks axe.
      console.log('next (turbopack): skipping the a11y/axe check (snoop.config.ts is not loaded)');
      page.close();
      return;
    }

    await page.waitFor(showView('App'), 'the App view');
    await page.waitFor("!!document.querySelector('iframe')", 'the app iframe');
    await page.evaluate(
      `document.querySelector('iframe').src = 'http://localhost:${appPort}/rules/a11y'`,
    );

    // The app iframe is cross-origin, so it is driven through its own target.
    const frame = await chrome.frame('/rules/a11y');
    await frame.waitFor(
      '!!document.querySelector(\'button[data-demo="unnamed-button"][data-snoop-src]\')',
      'the a11y page',
      90_000,
    );
    await page.waitFor(toolReady('Inspect'), 'the agent to connect', 30_000);
    await page.evaluate(pressTool('Inspect'));
    await sleep(1_000);
    await frame.evaluate(
      "document.querySelector('button[data-demo=\"unnamed-button\"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))",
    );
    await page.waitFor(clickButtonIn('.inspector', 'Quality'), 'the Quality tab');
    await page.waitFor(inspectorHas('a11y/axe'), 'an a11y/axe finding', 45_000);
    console.log(
      `next: a11y/axe in Quality (${await page.evaluate(inspectorLines('/axe-core/i'))})`,
    );
    frame.close();

    // Switching back from App to Canvas must work on Next too.
    await page.waitFor(showView('Canvas'), 'the Canvas tab to be enabled again');
    await page.waitFor(selectComponent('Card'), 'selecting Card again');
    const back = await chrome.frame('/snoop-canvas');
    await back.waitFor(
      '!!document.querySelector(\'[data-snoop-canvas-root] [data-snoop-src*="Card.tsx"]\')',
      'Card in the canvas after returning from App',
      60_000,
    );
    console.log('next: back from App to Canvas');
    back.close();
    page.close();
  } catch (error) {
    console.error(`--- next dev output ---\n${next.log().split('\n').slice(-30).join('\n')}`);
    throw error;
  } finally {
    stop(next.child);
  }
}

const binary = findChrome();
if (!binary) {
  if (process.env.CI) fail('No Chrome found. Set SNOOP_CHROME.');
  console.warn('Skipping dashboard e2e: no Chrome found. Set SNOOP_CHROME to run it.');
  process.exit(0);
}
if (!existsSync(join(root, 'packages/adapter-vite/dist/client/index.html'))) {
  fail('Build the packages first: pnpm build');
}

const profile = mkdtempSync(join(tmpdir(), 'snoop-dashboard-e2e-'));
let chrome;
try {
  chrome = await startChrome(binary, profile);
  if (only !== 'next') await viteChecks(chrome);
  if (only !== 'vite') await nextChecks(chrome);
  console.log('Dashboard e2e passed.');
} finally {
  for (const child of children) stop(child);
  await sleep(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
