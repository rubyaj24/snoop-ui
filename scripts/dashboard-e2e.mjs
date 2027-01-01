// Dashboard end-to-end checks: start a demo dev server, open /ui in headless
// Chrome and drive it like a user, over raw CDP with the existing `ws`
// dependency (no Playwright).
//
//   Vite (examples/demo-vite):
//     - the Explorer lists components and the canvas renders the selection
//     - Inspect + a click on the pale post time shows a11y/contrast in Quality
//     - "Translate post" throws; render/error shows in Quality (App view)
//     - the Storybook tab lists Button's stories and renders the one picked, with no Storybook installed
//     - 5999-byte and 50 KB args stories render with cookies set; a canvas request the server rejects (431)
//       shows the generic failure message, Storybook can be re-entered, and the notice clears
//     - a 13 s component shows "Still loading the canvas" (no failure, no view switch) and then renders
//     - the Diff, Usage, Cascade and Impact chunks are requested only when their view opens (CDP Network events)
//   Next.js (examples/demo-next):
//     - the isolated canvas (dev-only snoop-canvas route) renders the selection
//     - Inspect + a click on a button with no name shows a11y/axe in Quality
//     - with no Storybook, the Storybook tab shows the setup command to copy
//     - the same story-args, 431 and recovery checks through the Next /__snoop proxy
//     - the same slow-canvas check (a 13 s component) on the Next canvas route
//
// Run after `pnpm build`. Without Chrome it skips locally and fails in CI.
// `--only vite` or `--only next` runs one part; `--turbo` runs Next with Turbopack.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  const eventHandlers = [];
  socket.on('message', (data) => {
    const message = JSON.parse(String(data));
    if (message.id === undefined && message.method) {
      for (const handler of eventHandlers) handler(message.method, message.params);
    }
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
  const onEvent = (handler) => {
    eventHandlers.push(handler);
  };
  return { send, evaluate, waitFor, onEvent, close: () => socket.close() };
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

// States menu: every forced pseudo-state must change computed style on the
// selected element while on, and revert when off. `ev(body)` evaluates a body
// (using `d`, the preview document) inside the preview frame.
const report = process.argv.includes('--report');
const STATE_TARGETS = [
  ['hover', 'LikeButton'],
  ['focus', 'LikeButton'],
  ['active', 'LikeButton'],
  ['focus-visible', 'LikeButton'],
  ['focus-within', 'Composer'],
];
const STYLE_PROBE = `const el = window.__snoopProbe ?? d.querySelector('[data-snoop-pseudo]');
  if (!el) return null;
  window.__snoopProbe = el;
  const s = d.defaultView.getComputedStyle(el);
  return ['color','backgroundColor','borderTopColor','boxShadow','outlineStyle','outlineWidth','transform','opacity','borderTopWidth']
    .map((k) => s[k]).join('|');`;
const pseudoCheckbox = (pseudo) => `(() => {
  const label = [...document.querySelectorAll('.pseudo-toggle')].find((l) => l.textContent.trim() === ':${pseudo}');
  return label ? label.querySelector('input').checked : null;
})()`;
const clickPseudo = (pseudo) => `(() => {
  const label = [...document.querySelectorAll('.pseudo-toggle')].find((l) => l.textContent.trim() === ':${pseudo}');
  if (!label) return false;
  label.querySelector('input').click();
  return true;
})()`;
const statesText = (title, list) => `(() => {
  const h = [...document.querySelectorAll('.states-panel h3')].find((e) => e.textContent.trim() === ${JSON.stringify(title)});
  return h ? [...h.parentElement.querySelectorAll('${list} code')].map((c) => c.textContent).join(' ') : '(section hidden)';
})()`;

// Lazy chunks: the Usage, Diff, Cascade and Impact views are separate files that
// the dashboard requests only when the view opens. Load the dashboard with Network events on,
// check no such chunk was requested, then open each view and check that its chunk
// (and only its chunk) arrives and the view renders.
const LAZY_CHUNKS = ['usage-panel', 'diff-page', 'cascade-view', 'impact-view'];
async function lazyChunkChecks(label, chrome, url) {
  // A page of its own, so the views opened here leave the main flow untouched.
  const page = await chrome.open('about:blank');
  const requested = new Set();
  page.onEvent((method, params) => {
    if (method !== 'Network.requestWillBeSent') return;
    const file = params.request.url.split(/[?#]/)[0].split('/').pop() ?? '';
    const name = LAZY_CHUNKS.find((chunk) => file.startsWith(`${chunk}-`) && file.endsWith('.js'));
    if (name) requested.add(name);
  });
  await page.send('Network.enable');
  await page.send('Page.enable');
  await page.send('Page.navigate', { url });
  await page.waitFor(
    "document.querySelectorAll('.tree-item-select').length > 3",
    'the component tree',
    60_000,
  );
  if (requested.size > 0) {
    fail(`${label}: chunks requested at page load: ${[...requested].join(', ')}`);
  }

  const openNav = (text) => `(() => {
    const a = [...document.querySelectorAll('.topbar-link')].find((l) => l.textContent.trim() === ${JSON.stringify(text)});
    if (!a) return false;
    a.click();
    return true;
  })()`;
  const open = async (chunk, action, renders) => {
    if (requested.has(chunk)) fail(`${label}: ${chunk} was requested before its view opened`);
    await page.waitFor(action, `opening the view for ${chunk}`);
    await page.waitFor(renders, `the ${chunk} view to render`, 30_000);
    if (!requested.has(chunk)) fail(`${label}: opening the view did not request ${chunk}`);
  };

  await open('diff-page', openNav('Diff'), "!!document.querySelector('.diff-page')");
  if (requested.has('usage-panel')) fail(`${label}: opening Diff also fetched the usage chunk`);
  await open('usage-panel', openNav('Usage map'), "!!document.querySelector('.usage-page')");
  await page.waitFor(openNav('Workbench'), 'the Workbench link');
  await page.waitFor(
    "!!document.querySelector('.workbench') && !document.querySelector('.workbench').hidden",
    'the workbench',
  );
  await page.waitFor(clickButtonIn('.inspector', 'Appearance'), 'the Appearance section');
  await open(
    'cascade-view',
    clickButtonIn('.inspector', 'Cascade'),
    "!!document.querySelector('.cascade-view')",
  );
  await open(
    'impact-view',
    clickButtonIn('.inspector', 'Impact'),
    "!!document.querySelector('.impact-view')",
  );
  await page.send('Page.navigate', { url });
  await page.waitFor(
    "document.querySelectorAll('.tree-item-select').length > 3",
    'the component tree after reload',
    60_000,
  );
  await staleChunkChecks(label, page, openNav);
  page.close();
  console.log(
    `${label}: the Diff, Usage, Cascade and Impact chunks load only when their view opens`,
  );
}

// A chunk that fails to load (here: blocked, as after a rebuild renames it) must say Snoop was
// updated, offer Reload and Retry, and recover on Retry once the chunk loads again.
async function staleChunkChecks(label, page, openNav) {
  const errorText = "document.querySelector('.lazy-view.is-error')?.innerText ?? ''";
  await page.send('Network.setBlockedURLs', { urls: ['*diff-page-*.js*'] });
  await page.waitFor(openNav('Diff'), 'the Diff link');
  await page.waitFor(`${errorText}.includes('Snoop was updated')`, 'the stale chunk error');
  const text = await page.evaluate(errorText);
  // Chrome words a stopped server like a rebuilt chunk, so both hints show.
  if (!text.includes('dev server is running'))
    fail(`${label}: stale chunk error lost the dev server hint: ${text}`);
  const buttons = await page.evaluate(
    "[...document.querySelectorAll('.lazy-view.is-error button')].map((b) => b.textContent.trim()).join(',')",
  );
  if (buttons !== 'Retry,Reload')
    fail(`${label}: expected Retry and Reload buttons, got "${buttons}"`);
  await page.send('Network.setBlockedURLs', { urls: [] });
  await page.waitFor(clickButtonIn('.lazy-view.is-error', 'Retry'), 'the Retry button');
  await page.waitFor("!!document.querySelector('.diff-page')", 'the Diff view after Retry', 30_000);
  console.log(
    `${label}: a failed chunk says Snoop was updated, with Reload and Retry; Retry recovers`,
  );
}

// The Providers screen: status bar, stage badge, Providers panel and footer.
async function providersUiChecks(label, page) {
  await page.waitFor(
    `(() => { const t = document.body.innerText; return t.includes('Isolated with wrappers') && t.includes('ThemeProvider \u2192 DataProvider') && t.includes('Wrappers applied'); })()`,
    'the Isolated with wrappers status bar and stage badge',
    30_000,
  );
  await page.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
  await page.waitFor(clickButtonIn('.inspector', 'Providers'), 'the Providers view');
  await page.waitFor(
    `(() => { const t = document.querySelector('.inspector')?.innerText ?? ''; return t.toLowerCase().includes('providers and context') && t.includes('ThemeProvider') && t.includes('Applied \u00b7 1/2') && t.includes('DataProvider') && t.includes('Applied \u00b7 2/2') && t.includes('Not needed') && t.includes('View configuration'); })()`,
    'the Providers and context panel',
    15_000,
  );
  await page.waitFor(
    `/Isolation: \\d+ supported \u00b7 \\d+ with wrappers \u00b7 \\d+ limited/.test(document.body.innerText)`,
    'the isolation footer counts',
    15_000,
  );
  await page.evaluate(clickButtonIn('.inspector', 'Props'));
  console.log(`${label}: the Providers screen shows status bar, stage badge, panel and footer`);
}

const clickStoryChip = (name) => `(() => {
  const el = [...document.querySelectorAll('.story-chip')].find((b) => b.textContent.replace('\u26a0', '').trim() === ${JSON.stringify(name)});
  if (!el) return false;
  el.click();
  return true;
})()`;

// Precedence with a story active: a prop control replaces only its own prop;
// every other prop keeps the story's args (defaults < fixtures < story args <
// overrides). Reset returns the prop to the story.
async function storyOverrideChecks(label, page) {
  const byId = (id) => `document.querySelector('[data-testid="${id}"]')`;
  await page.waitFor(
    `!!${byId('prop-size')} && (${byId('prop-source-variant')}?.innerText ?? '') === 'Story'`,
    'the prop controls with the story source label',
    15_000,
  );
  await page.waitFor(
    `(() => { const el = ${byId('prop-control-size')}; if (!el) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, 'sm');
      el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`,
    'the size control',
  );
  await page.waitFor(
    inFrame(
      "return !!d.querySelector('button.variant-secondary.size-sm') && d.body.innerText.includes('Post');",
    ),
    'the size override on top of the Secondary story args',
    30_000,
  );
  await page.waitFor(
    `(${byId('prop-source-size')}?.innerText ?? '') === 'Override' && (${byId('prop-source-variant')}?.innerText ?? '') === 'Story'`,
    'Override on size and Story on variant',
    10_000,
  );
  await page.waitFor(
    `(() => { const el = ${byId('prop-reset-all')}; if (!el || el.disabled) return false; el.click(); return true; })()`,
    'Reset overrides',
  );
  await page.waitFor(
    inFrame("return !!d.querySelector('button.variant-secondary.size-md');"),
    'the story args after reset',
    30_000,
  );
  console.log(`${label}: a prop override layers over the active story's args`);
}

// Storybook tab: Button has three stories in examples/demo-vite. Picking one
// re-renders the canvas from that story's args, with no Storybook installed.
async function storybookChecks(label, page) {
  await page.waitFor(selectComponent('Button'), 'selecting Button');
  await page.waitFor(showView('Storybook'), 'the Storybook tab');
  await page.waitFor(
    `document.querySelectorAll('.story-chip').length === 4`,
    'the story chips (Primary, Secondary, Ghost, With Icon)',
    15_000,
  );
  await page.waitFor(
    inFrame(
      "return !!d.querySelector('button.variant-primary') && d.body.innerText.includes('Post');",
    ),
    'the Primary story in the canvas',
    30_000,
  );
  await page.waitFor(clickStoryChip('Secondary'), 'the Secondary chip');
  await page.waitFor(
    inFrame(
      "return !!d.querySelector('button.variant-secondary') && !d.querySelector('button.variant-primary');",
    ),
    'the canvas to change to the Secondary story',
    30_000,
  );
  const panel = `document.querySelector('.inspector')?.innerText ?? ''`;
  await page.waitFor(
    `(() => { const t = ${panel}; return t.includes('Current story') && t.includes('Button / Secondary') && t.includes('Args') && t.includes('"secondary"') && t.includes('Story availability') && t.includes('No stories') && t.includes('never edits it'); })()`,
    'the Current story, Args and Story availability cards',
    15_000,
  );
  await page.waitFor(
    `document.querySelector('[data-testid="story-source"]')?.textContent.includes('Button.stories.tsx') ?? false`,
    'the story source link',
    15_000,
  );
  await page.waitFor(
    `(document.querySelector('[data-testid="storybook-footer"]')?.textContent ?? '').includes('Storybook: 4 stories \u00b7 1 component')`,
    'the Storybook footer counts',
    15_000,
  );
  await storyOverrideChecks(label, page);
  // A story with a custom render function is listed but needs Storybook.
  await page.waitFor(clickStoryChip('With Icon'), 'the With Icon chip');
  await page.waitFor(
    `!!document.querySelector('[data-testid="story-needs-storybook"]')`,
    'the needs-Storybook state',
    15_000,
  );
  await storyArgsChecks(label, page, {
    file: join(root, 'examples/demo-vite/src/components/Args.stories.tsx'),
    importPath: './Button',
    component: 'Button',
    chipCount: 6,
  });
  await page.waitFor(showView('Canvas'), 'the Canvas view');
  await slowCanvasChecks(label, page, {
    file: join(root, 'examples/demo-vite/src/components/SlowBox.tsx'),
  });
  console.log(
    `${label}: the Storybook tab lists stories, renders the picked one and flags custom render`,
  );
}

// Cookies on the app origin: a few KB must not stop a story from rendering, and
// enough of them push the request headers past Node's 16 KB limit (a 431).
const setCookies = (count) => `(() => {
  for (let i = 0; i < ${count}; i++) document.cookie = 'e2e' + i + '=' + 'c'.repeat(3800) + '; path=/';
  return document.cookie.length;
})()`;
const clearCookies = `(() => {
  for (const c of document.cookie.split('; ')) document.cookie = c.split('=')[0] + '=; Max-Age=0; path=/';
  return document.cookie.length;
})()`;

// Story args travel by story id, not in the canvas URL: a 5999-byte and a 50 KB
// args story render with 8 KB+ of cookies, and a canvas request the server
// rejects (a 431 from oversized cookies) shows an accurate message, lets the
// user go back into the Storybook tab, and clears the message on recovery. The
// story file is temporary and lives only while this check runs.
const rescan = `(() => {
  const el = document.querySelector('button[aria-label="Rescan the project"]');
  if (!el || el.disabled) return false;
  el.click();
  return true;
})()`;

// `manualRescan`: Next.js does not watch files, so the scan is requested by hand.
async function storyArgsChecks(
  label,
  page,
  { file, importPath, component, chipCount, manualRescan = false },
) {
  const text = (length, letter) => JSON.stringify(letter.repeat(length));
  writeFileSync(
    file,
    `import { ${component} } from '${importPath}';\nexport default { title: 'E2E/Args', component: ${component} };\nexport const Small = { args: { children: ${text(5_900, 's')} } };\nexport const Big = { args: { children: ${text(50_000, 'b')} } };\n`,
  );
  const renders = (letter, length) =>
    inFrame(
      `const t = d.body.innerText; return t.includes(${JSON.stringify(letter.repeat(200))}) && t.length >= ${length};`,
    );
  const notice = `document.querySelector('.canvas-notice')?.innerText ?? ''`;
  try {
    if (manualRescan) await page.waitFor(rescan, 'the rescan button');
    await page.waitFor(
      `document.querySelectorAll('.story-chip').length === ${chipCount}`,
      'the temporary story chips',
      30_000,
    );
    const size = await page.evaluate(setCookies(3));
    if (size < 8_000) fail(`${label}: only ${size} bytes of cookies were set`);
    await page.waitFor(clickStoryChip('Small'), 'the Small chip');
    await page.waitFor(renders('s', 5_900), 'the 5999-byte args story in the canvas', 60_000);
    await page.waitFor(clickStoryChip('Big'), 'the Big chip');
    await page.waitFor(renders('b', 50_000), 'the 50 KB args story in the canvas', 60_000);
    console.log(`${label}: 5999-byte and 50 KB args stories render with ${size} bytes of cookies`);

    // The server rejects the canvas request (431): generic message, not the stale-plugin one.
    await page.evaluate(setCookies(8));
    await page.waitFor(clickStoryChip('Small'), 'the Small chip');
    await page.waitFor(
      `${notice}.includes('The canvas failed to load')`,
      'the canvas failure message',
      30_000,
    );
    const shown = await page.evaluate(notice);
    if (/Rebuild the Snoop Vite plugin|adapter/i.test(shown)) {
      fail(`${label}: a rejected canvas request was blamed on the plugin: ${shown}`);
    }
    console.log(`${label}: a canvas request the server rejects shows the generic failure message`);

    // Recovery: the same component is re-enterable and the message clears.
    await page.evaluate(clearCookies);
    await page.waitFor(showView('Canvas'), 'the Canvas view to be re-entered');
    await page.waitFor(showView('Storybook'), 'the Storybook tab to be re-entered');
    await page.waitFor(clickStoryChip('Small'), 'the Small chip after recovery');
    await page.waitFor(renders('s', 5_900), 'the story after recovery', 60_000);
    await page.waitFor(`${notice} === ''`, 'the canvas notice to clear', 15_000);
    console.log(`${label}: Storybook is re-entered after a canvas failure and the notice clears`);
  } finally {
    await page.evaluate(clearCookies).catch(() => undefined);
    rmSync(file, { force: true });
  }
  if (manualRescan) await page.waitFor(rescan, 'the rescan button');
  await page.waitFor(
    `document.querySelectorAll('.story-chip').length === ${chipCount - 2}`,
    'the temporary stories to go away',
    30_000,
  );
}

// A canvas that takes longer than the ready timeout (a slow module, a cold
// compile) is not a failure: the view stays on Canvas, the iframe is not
// replaced, a calm "Still loading" status shows, and the component renders
// once it is done. The component file is temporary.
async function slowCanvasChecks(label, page, { file, clientDirective = '', manualRescan = false }) {
  const marker = 'SLOWBOX-E2E-RENDERED';
  writeFileSync(
    file,
    `${clientDirective}await new Promise((r) => setTimeout(r, 13000));\nexport function SlowBox() { return <div>${marker}</div>; }\n`,
  );
  const canvasFrameSrc = `document.querySelector('iframe')?.getAttribute('src') ?? ''`;
  try {
    if (manualRescan) await page.waitFor(rescan, 'the rescan button');
    await page.waitFor(selectComponent('SlowBox'), 'selecting SlowBox', 60_000);
    await page.waitFor(showView('Canvas'), 'the Canvas view');
    await page.evaluate(`window.__e2eFrame = document.querySelector('iframe')`);
    await page.waitFor(
      `!!document.querySelector('[data-testid="canvas-slow"]')`,
      'the still-loading status',
      45_000,
    );
    const shown = await page.evaluate(`document.querySelector('.canvas-notice')?.innerText ?? ''`);
    const src = await page.evaluate(canvasFrameSrc);
    const kept = await page.evaluate(`window.__e2eFrame === document.querySelector('iframe')`);
    if (/failed to load|Rebuild the Snoop/.test(shown))
      fail(`${label}: slow canvas reported a failure: ${shown}`);
    if (!/canvas/.test(src)) fail(`${label}: slow canvas switched views (iframe src ${src})`);
    if (!kept) fail(`${label}: slow canvas replaced the iframe`);
    await page.waitFor(
      `(document.querySelector('iframe')?.contentDocument?.body?.innerText ?? '').includes(${JSON.stringify(marker)})`,
      'the slow component to render',
      60_000,
    );
    await page.waitFor(
      `!document.querySelector('[data-testid="canvas-slow"]')`,
      'the still-loading status to clear',
      15_000,
    );
    if (!(await page.evaluate(`window.__e2eFrame === document.querySelector('iframe')`))) {
      fail(`${label}: the slow canvas iframe was replaced`);
    }
    console.log(
      `${label}: a canvas slower than the ready timeout shows "Still loading", no failure, no view switch, and renders`,
    );
  } finally {
    rmSync(file, { force: true });
  }
  if (manualRescan) await page.waitFor(rescan, 'the rescan button');
}

// Props and data controls: change a string, boolean, select/variant and JSON
// control, assert the canvas DOM changed without a reload, and that reset
// restores it. `ev(body)` evaluates a body (using `d`) inside the canvas frame.
async function propControlsChecks(label, page, ev, { logCalls }) {
  const byId = (id) => `document.querySelector('[data-testid="${id}"]')`;
  const setValue = (id, value) =>
    page.evaluate(`(() => {
      const el = ${byId(id)};
      if (!el) return false;
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
        : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      return true;
    })()`);
  const click = (id) =>
    page.evaluate(
      `(() => { const el = ${byId(id)}; if (!el || el.disabled) return false; el.click(); return true; })()`,
    );
  const dashText = (id) => page.evaluate(`${byId(id)}?.innerText ?? ''`);
  const inCanvas = async (body, what, timeout = 60_000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await ev(body).catch(() => false)) return;
      await sleep(400);
    }
    fail(`${label}: timed out waiting for ${what}`);
  };
  const expectCount = async (text) => {
    await page.waitFor(
      `(${byId('prop-override-count')}?.innerText ?? '').includes(${JSON.stringify(text)})`,
      `the count "${text}"`,
      10_000,
    );
  };
  const openProps = async (component) => {
    await page.waitFor(selectComponent(component), `selecting ${component}`);
    await page.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
    await page.evaluate(
      `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'Props'); if (b) b.click(); return !!b; })()`,
    );
    await page.waitFor(`!!${byId('prop-controls')}`, 'the prop controls', 15_000);
  };

  // String, boolean and reset on PostMeta.
  await openProps('PostMeta');
  await inCanvas(`return d.body.innerText.includes('@Handle');`, 'PostMeta with placeholder props');
  await ev(`window.__snoopE2e = 'kept'; return true;`);
  await expectCount('0 preview overrides \u00b7 Source unchanged');
  if (!(await setValue('prop-control-name', 'Ada Lovelace')))
    fail(`${label}: no string control for name`);
  await inCanvas(
    `return d.body.innerText.includes('Ada Lovelace');`,
    'the string override in the canvas',
    15_000,
  );
  if ((await dashText('prop-source-name')) !== 'Override')
    fail(`${label}: name is not labelled Override`);
  await expectCount('1 preview override \u00b7 Source unchanged');
  if (!(await click('prop-control-verified'))) fail(`${label}: no boolean control for verified`);
  await inCanvas(
    `return !!d.querySelector('[class*="verified"]');`,
    'the boolean override in the canvas',
    15_000,
  );
  await expectCount('2 preview overrides \u00b7 Source unchanged');
  // A just-over-cap string is refused with an error, and another prop's edit still reaches the canvas.
  if (!(await setValue('prop-control-name', 'x'.repeat(200_001))))
    fail(`${label}: no string control for the size cap`);
  await page.waitFor(
    `(${byId('prop-control-name-error')}?.innerText ?? '').includes('too large')`,
    'the too-large error',
    10_000,
  );
  await click('prop-control-verified');
  await inCanvas(
    `return !d.querySelector('[class*="verified"]') && d.body.innerText.includes('Ada Lovelace');`,
    'an edit to another prop after an over-cap string',
    15_000,
  );
  await click('prop-control-verified');
  await inCanvas(
    `return !!d.querySelector('[class*="verified"]');`,
    'the boolean override restored',
    15_000,
  );
  if ((await ev(`return window.__snoopE2e;`)) !== 'kept')
    fail(`${label}: the canvas reloaded instead of re-rendering`);
  await click('prop-reset-name');
  await inCanvas(
    `return !d.body.innerText.includes('Ada Lovelace') && d.body.innerText.includes('Name');`,
    'the per-prop reset',
    15_000,
  );
  await expectCount('1 preview override');
  await click('prop-reset-all');
  await inCanvas(`return !d.querySelector('[class*="verified"]');`, 'reset all', 15_000);
  await expectCount('0 preview overrides \u00b7 Source unchanged');
  console.log(`${label}: string and boolean controls change the canvas and reset restores it`);

  // Select control and variant switcher on Button.
  await openProps('Button');
  await inCanvas(
    `return !!d.querySelector('button.variant-primary');`,
    'Button with its default variant',
  );
  await page.waitFor(`!!${byId('variant-variant-ghost')}`, 'the variant chips', 10_000);
  if (!(await click('variant-variant-ghost'))) fail(`${label}: no ghost variant chip`);
  await inCanvas(
    `return !!d.querySelector('button.variant-ghost') && !d.querySelector('button.variant-primary');`,
    'the variant chip in the canvas',
    15_000,
  );
  if (!(await setValue('prop-control-variant', 'secondary')))
    fail(`${label}: no select control for variant`);
  await inCanvas(
    `return !!d.querySelector('button.variant-secondary');`,
    'the select control in the canvas',
    15_000,
  );
  await click('prop-reset-variant');
  await inCanvas(
    `return !!d.querySelector('button.variant-primary');`,
    'the variant reset',
    15_000,
  );
  console.log(
    `${label}: the variant switcher and select control change the canvas and reset restores it`,
  );

  // Fixtures render PostCard; JSON edits, validation and function logging.
  await openProps('PostCard');
  await inCanvas(
    `return d.body.innerText.includes('Shipped the new onboarding flow today');`,
    'PostCard rendered from its fixtures',
    90_000,
  );
  const original = await page.evaluate(`${byId('prop-control-post')}?.value ?? ''`);
  if (!original.includes('"likes": 128'))
    fail(`${label}: the post control does not show the fixture (${original.slice(0, 80)})`);
  const edited = JSON.stringify({ ...JSON.parse(original), text: 'Edited by the e2e' });
  await setValue('prop-control-post', edited);
  await inCanvas(
    `return d.body.innerText.includes('Edited by the e2e');`,
    'the JSON override in the canvas',
    15_000,
  );
  await setValue('prop-control-post', '{ "id": ');
  await page.waitFor(`!!${byId('prop-control-post-error')}`, 'the JSON error', 10_000);
  if (!(await dashText('prop-control-post-error')).startsWith('Invalid JSON'))
    fail(`${label}: unclear JSON error`);
  if (!(await ev(`return d.body.innerText.includes('Edited by the e2e');`)))
    fail(`${label}: the canvas lost its last valid value`);
  await click('prop-reset-post');
  await inCanvas(
    `return d.body.innerText.includes('Shipped the new onboarding flow today');`,
    'the JSON reset',
    15_000,
  );
  if (logCalls) {
    if (!(await click('prop-control-onOpen'))) fail(`${label}: no function control for onOpen`);
    await sleep(500);
    await inCanvas(
      `const b = [...d.querySelectorAll('button')].find((b) => b.textContent.includes('\u{1F4AC}')); if (!b) return false; b.click(); return true;`,
      'the comments button',
      15_000,
    );
    await page.waitFor(
      `(${byId('prop-call-log')}?.innerText ?? '').includes('onOpen("p9")')`,
      'the logged onOpen call',
      10_000,
    );
    console.log(`${label}: a function prop is logged, not executed from user input`);
  }
  console.log(`${label}: PostCard renders from fixtures; JSON controls validate and reset`);
}

// Compare states: PostCard's boolean, string and array props are detected as
// reproducible states, and the grid renders one canvas frame per tile with the
// state's prop overrides applied.
async function compareStatesChecks(label, page) {
  await page.waitFor(selectComponent('PostCard'), 'selecting PostCard');
  await page.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
  await page.waitFor(
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'States'); if (b) b.click(); return !!b; })()`,
    'the States tab',
  );
  await page.waitFor(
    `(() => { const t = document.querySelector('[data-testid="reproducible-states"]')?.innerText ?? ''; return t.includes('Loading') && t.includes('Disabled') && t.includes('Error') && t.includes('Empty') && t.includes('Extracted') && t.includes('Pseudo'); })()`,
    'the Reproducible states list with source labels',
    15_000,
  );
  await page.waitFor(showView('Compare states'), 'the Compare states toggle');
  await page.waitFor(
    `document.querySelectorAll('[data-testid="compare-tile"]').length === 4`,
    'the four state tiles',
    30_000,
  );
  const tileText = (state) =>
    `(() => { const t = document.querySelector('[data-testid="compare-tile"][data-state="${state}"]'); const f = t?.querySelector('iframe'); try { return f?.contentDocument?.body?.innerText ?? ''; } catch { return ''; } })()`;
  await page.waitFor(
    `${tileText('loading')}.includes('Loading post')`,
    'the Loading tile rendering the loading state',
    60_000,
  );
  await page.waitFor(
    `${tileText('empty')}.includes('No posts yet')`,
    'the Empty tile rendering the empty state',
    60_000,
  );
  // Each tile frame fits its content: no inner scrollbar.
  await page.waitFor(
    `[...document.querySelectorAll('[data-testid="compare-tile"] iframe')].every((f) => { try { const d = f.contentDocument.documentElement; return d.scrollHeight <= f.clientHeight + 1; } catch { return false; } })`,
    'every tile frame fitting its content',
    30_000,
  );
  await page.waitFor(
    `document.querySelectorAll('.compare-tile .compare-selected').length === 1`,
    'exactly one Selected badge',
  );
  // PostCard's `post` and `author` come from fixtures, so no tile claims they are missing.
  if (await page.evaluate(`document.querySelectorAll('.compare-missing').length > 0`))
    fail(`${label}: a Compare tile reports missing props although fixtures supply them`);
  await page.waitFor(showView('Preview one'), 'the Preview one toggle');
  await sleep(1_500);
  if (
    await page.evaluate(
      `(document.querySelector('.canvas-notice')?.innerText ?? '').includes('Missing required props')`,
    )
  )
    fail(`${label}: Preview one reports missing props although fixtures supply them`);
  // A required prop with no fixture is still reported.
  await page.waitFor(selectComponent('CommentList'), 'selecting CommentList');
  await page.waitFor(
    `(document.querySelector('.canvas-notice')?.innerText ?? '').includes('Missing required props that need real values: comments')`,
    'the missing-props notice for a required prop without a fixture',
    15_000,
  );
  console.log(
    `${label}: missing props are reported only when no fixture, default or override supplies them`,
  );
  console.log(`${label}: Compare states renders a tile per detected state with its prop overrides`);
}

// Saved scenarios: change a prop, save it as a scenario, reload the dashboard, apply
// it, see the canvas reflect the override, delete it, and confirm the only thing
// written on disk is the scenario file under .snoop/scenarios.
async function scenarioChecks(label, page, ev, projectDir) {
  const scenarioDir = join(projectDir, '.snoop', 'scenarios');
  const files = () => (existsSync(scenarioDir) ? readdirSync(scenarioDir).sort() : []);
  const tracked = () =>
    execFileSync('git', ['status', '--porcelain', '--', projectDir], {
      cwd: root,
      encoding: 'utf8',
    });
  const before = { files: files(), tracked: tracked() };
  if (before.files.length) fail(`${label}: unexpected scenarios before the check: ${before.files}`);
  const inCanvas = async (text, what) => {
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      if (await ev(`return d.body.innerText.includes(${JSON.stringify(text)});`).catch(() => false))
        return;
      await sleep(400);
    }
    fail(`${label}: timed out waiting for ${what}`);
  };
  const openCanvas = async () => {
    await page.waitFor(showView('Canvas'), 'the Canvas view');
    await page.waitFor(selectComponent('PostMeta'), 'selecting PostMeta');
    await page.waitFor(
      `!!document.querySelector('[data-testid="scenario-bar"]')`,
      'the scenario bar',
      30_000,
    );
  };
  const setName = (value) =>
    page.evaluate(`(() => {
      const el = document.querySelector('[data-testid="prop-control-name"]');
      if (!el) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
  const hasChip = (text) =>
    `[...document.querySelectorAll('[data-testid="scenario-bar"] button')].some((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
  const chip = (text) =>
    `(() => { const b = [...document.querySelectorAll('[data-testid="scenario-bar"] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}); if (!b || b.disabled) return false; b.click(); return true; })()`;

  await openCanvas();
  await page.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
  await page.evaluate(
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'Props'); if (b) b.click(); return !!b; })()`,
  );
  await page.waitFor(
    `!!document.querySelector('[data-testid="prop-controls"]')`,
    'the prop controls',
    15_000,
  );
  await page.waitFor(
    `!!document.querySelector('[data-testid="prop-control-name"]')`,
    'the name control',
    15_000,
  );
  // Nothing to save until a prop changes.
  if (await page.evaluate(`!document.querySelector('.scenario-save').disabled`))
    fail(`${label}: + Save current is enabled without overrides`);
  await inCanvas('@Handle', 'PostMeta with placeholder props');
  if (!(await setName('Scenario Ada'))) fail(`${label}: no name control`);
  await inCanvas('Scenario Ada', 'the override in the canvas');
  await page.waitFor(chip('+ Save current'), 'the enabled + Save current chip');
  await page.waitFor(`!!document.querySelector('.scenario-name input')`, 'the name field');
  await page.evaluate(`(() => {
    const el = document.querySelector('.scenario-name input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'E2E Ada');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(300);
  await page.evaluate(`document.querySelector('.scenario-name button[type="submit"]').click()`);
  await page.waitFor(hasChip('E2E Ada'), 'the saved scenario chip', 15_000);
  const saved = files();
  if (saved.length !== 1 || !saved[0].endsWith('.json'))
    fail(`${label}: expected one scenario file, found ${JSON.stringify(saved)}`);
  console.log(`${label}: a scenario is saved under .snoop/scenarios (${saved[0]})`);

  // A fresh dashboard load lists it; applying restores the override in the canvas.
  await page.evaluate('location.reload()').catch(() => undefined);
  await sleep(1_500);
  await page.waitFor(
    `!!document.querySelector('.tree-item-select')`,
    'the reloaded dashboard',
    60_000,
  );
  await openCanvas();
  await page.waitFor(hasChip('E2E Ada'), 'the scenario after reload', 15_000);
  await inCanvas('@Handle', 'the default canvas after reload');
  await page.waitFor(chip('E2E Ada'), 'applying the scenario');
  await inCanvas('Scenario Ada', 'the canvas reflecting the applied scenario');
  await page.waitFor(
    `document.querySelector('[data-testid="scenario-bar"] .is-active')?.textContent.trim() === 'E2E Ada'`,
    'the scenario chip marked active',
  );
  console.log(`${label}: the scenario survives a reload and the canvas reflects it when applied`);

  // Delete it from the Scenarios tab.
  await page.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
  await page.waitFor(
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'Scenarios'); if (b) b.click(); return !!b; })()`,
    'the Scenarios tab',
  );
  await page.waitFor(
    `!!document.querySelector('[data-testid="scenarios-card"]')`,
    'the Saved scenarios card',
  );
  await page.waitFor(
    `(() => { const b = [...document.querySelectorAll('[data-testid="scenarios-card"] button')].find((b) => b.textContent.trim() === 'Delete'); if (!b) return false; b.click(); return true; })()`,
    'the Delete button',
  );
  await page.waitFor(
    `!document.querySelector('[data-testid="scenario-bar"]').innerText.includes('E2E Ada')`,
    'the scenario chip to disappear',
  );
  await sleep(500);
  const after = { files: files(), tracked: tracked() };
  if (after.files.length) fail(`${label}: scenario file left behind: ${after.files}`);
  if (after.tracked !== before.tracked)
    fail(`${label}: the scenario flow changed files outside .snoop/scenarios:\n${after.tracked}`);
  console.log(`${label}: deleting the scenario removes its file; nothing else on disk changed`);
}

// Scenario robustness: a double-click on Save, an unreadable scenarios file, two
// dashboard pages saving at once, and the Scenarios tab (rename, apply, delete).
// Every file it writes lives under .snoop/scenarios and is removed again.
async function scenarioRobustnessChecks(label, chrome, page, ev, projectDir) {
  const scenarioDir = join(projectDir, '.snoop', 'scenarios');
  const files = () => (existsSync(scenarioDir) ? readdirSync(scenarioDir).sort() : []);
  const clean = () => {
    for (const file of files()) rmSync(join(scenarioDir, file), { force: true });
  };
  const read = (file) => readFileSync(join(scenarioDir, file), 'utf8');
  const names = () => {
    const main = files().find((f) => f.endsWith('.json') && !/\.invalid-\d+\.json$/.test(f));
    if (!main) return [];
    return JSON.parse(read(main)).scenarios.map((s) => s.name);
  };
  const setValue = (selector, value) => `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`;
  const barButton = (text) =>
    `(() => { const b = [...document.querySelectorAll('[data-testid="scenario-bar"] button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}); if (!b || b.disabled) return false; b.click(); return true; })()`;
  const hasChip = (text) =>
    `[...document.querySelectorAll('[data-testid="scenario-bar"] button')].some((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
  const rowButton = (name, text) =>
    `(() => { const row = [...document.querySelectorAll('[data-testid="scenarios-card"] .scenario-row')].find((r) => r.querySelector('.state-name')?.textContent.trim() === ${JSON.stringify(name)}); const b = row && [...row.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b || b.disabled) return false; b.click(); return true; })()`;
  const cardHas = (text) =>
    `document.querySelector('[data-testid="scenarios-card"]')?.innerText.includes(${JSON.stringify(text)}) ?? false`;
  const inspectorTab = (tab) =>
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === ${JSON.stringify(tab)}); if (b) b.click(); return !!b; })()`;
  const prepare = async (pg, tab) => {
    await pg.waitFor(`!!document.querySelector('.tree-item-select')`, 'the dashboard', 60_000);
    await pg.waitFor(showView('Canvas'), 'the Canvas view');
    await pg.waitFor(selectComponent('PostMeta'), 'selecting PostMeta');
    await pg.waitFor(
      `!!document.querySelector('[data-testid="scenario-bar"]')`,
      'the scenario bar',
      30_000,
    );
    await pg.waitFor(clickButtonIn('.inspector', 'Properties'), 'the Properties section');
    await pg.waitFor(inspectorTab(tab), `the ${tab} tab`);
    if (tab === 'Props')
      await pg.waitFor(
        `!!document.querySelector('[data-testid="prop-control-name"]')`,
        'the name control',
        15_000,
      );
    await sleep(800);
  };
  const saveAs = async (pg, scenario, propValue, { doubleClick = false } = {}) => {
    await pg.waitFor(setValue('[data-testid="prop-control-name"]', propValue), 'the name control');
    await pg.waitFor(barButton('+ Save current'), 'the enabled + Save current chip');
    await pg.waitFor(`!!document.querySelector('.scenario-name input')`, 'the name field');
    await pg.evaluate(setValue('.scenario-name input', scenario));
    await sleep(300);
    await pg.evaluate(`(() => {
      const b = document.querySelector('.scenario-name button[type="submit"]');
      b.click();
      ${doubleClick ? 'b.click();' : ''}
    })()`);
  };
  clean();
  let second;
  try {
    // (a) Two quick clicks on Save give one consistent list.
    await prepare(page, 'Props');
    await saveAs(page, 'E2E Dbl', 'Dbl Ada', { doubleClick: true });
    await page.waitFor(hasChip('E2E Dbl'), 'the saved scenario chip', 15_000);
    await sleep(1_000);
    const dbl = names();
    if (dbl.length !== 1 || dbl[0] !== 'E2E Dbl')
      fail(`${label}: double-click Save left ${JSON.stringify(dbl)} on disk`);
    const chips = await page.evaluate(
      `[...document.querySelectorAll('[data-testid="scenario-bar"] button')].filter((b) => b.textContent.trim() === 'E2E Dbl').length`,
    );
    if (chips !== 1) fail(`${label}: double-click Save shows ${chips} chips`);
    console.log(`${label}: a double-click on Save leaves one scenario and a valid file`);

    // (b) An unreadable file shows the message; "Move aside" keeps it as .invalid-<n>.json.
    const main = files().find((f) => f.endsWith('.json'));
    const garbage = '{"scenarios": [ {"name": "x",},]';
    writeFileSync(join(scenarioDir, main), garbage);
    await page.evaluate('location.reload()').catch(() => undefined);
    await sleep(1_500);
    await prepare(page, 'Scenarios');
    await page.waitFor(
      `(document.querySelector('[data-testid="scenario-bar"] .scenario-error')?.innerText ?? '').includes('Move aside and start fresh')`,
      'the unreadable-file message',
      15_000,
    );
    const message = await page.evaluate(
      `document.querySelector('[data-testid="scenario-bar"] .scenario-error').innerText`,
    );
    if (!/read|valid|parse|JSON/i.test(message))
      fail(`${label}: the unreadable message does not say why: ${message}`);
    if (await page.evaluate(`!document.querySelector('.scenario-save').disabled`))
      fail(`${label}: + Save current is enabled while the file is unreadable`);
    if (read(main) !== garbage) fail(`${label}: the unreadable file was modified`);
    await page.waitFor(
      `(() => { const b = [...document.querySelectorAll('[data-testid="scenario-bar"] button')].find((b) => b.textContent.trim() === 'Move aside and start fresh'); if (!b) return false; b.click(); return true; })()`,
      'the Move aside button',
    );
    await page.waitFor(
      `!document.querySelector('[data-testid="scenario-bar"] .scenario-error')`,
      'the message to clear',
    );
    const aside = files().filter((f) => /\.invalid-\d+\.json$/.test(f));
    if (aside.length !== 1) fail(`${label}: expected one .invalid file, found ${files()}`);
    if (read(aside[0]) !== garbage) fail(`${label}: the moved-aside file lost its content`);
    console.log(`${label}: an unreadable file shows why and "Move aside" keeps it as ${aside[0]}`);
    clean();
    await page.evaluate('location.reload()').catch(() => undefined);
    await sleep(1_500);

    // (c) Two dashboard pages saving at once keep both scenarios.
    const url = await page.evaluate('location.href');
    second = await chrome.open(url);
    await prepare(second, 'Props');
    await prepare(page, 'Props');
    await saveAs(page, 'E2E One', 'One');
    await page.waitFor(hasChip('E2E One'), 'the first page saving', 15_000);
    await saveAs(second, 'E2E Two', 'Two');
    await second.waitFor(hasChip('E2E Two'), 'the second page saving', 20_000);
    await second.waitFor(hasChip('E2E One'), 'the second page keeping the first scenario', 20_000);
    await sleep(500);
    const both = names();
    if ([...both].sort().join('|') !== 'E2E One|E2E Two')
      fail(`${label}: concurrent saves left ${JSON.stringify(both)}`);
    console.log(`${label}: two pages saving at once keep both scenarios`);
    second.close();
    second = undefined;
    // A background tab pauses CSS transitions; later checks read transitioned styles.
    await page.send('Page.bringToFront');

    // (e) Scenarios tab: rename, apply, delete. This page still holds the old revision.
    await page.waitFor(inspectorTab('Scenarios'), 'the Scenarios tab');
    await page.waitFor(
      `!!document.querySelector('[data-testid="scenarios-card"]')`,
      'the Saved scenarios card',
    );
    await page.waitFor(rowButton('E2E One', 'Rename'), 'the Rename button');
    await page.waitFor(
      setValue('[data-testid="scenarios-card"] .scenario-name input', 'E2E Uno'),
      'the rename field',
    );
    await sleep(300);
    await page.evaluate(
      `document.querySelector('[data-testid="scenarios-card"] .scenario-name button[type="submit"]').click()`,
    );
    await page.waitFor(cardHas('E2E Uno'), 'the renamed scenario');
    await page.waitFor(cardHas('E2E Two'), 'the other page\u2019s scenario after the retry');
    await sleep(500);
    if ([...names()].sort().join('|') !== 'E2E Two|E2E Uno')
      fail(`${label}: rename left ${JSON.stringify(names())}`);
    // The renamed scenario is still the active one; reset to Default, then apply it.
    await page.waitFor(barButton('Default'), 'the Default chip');
    await page.waitFor(rowButton('E2E Uno', 'Apply'), 'the Apply button');
    await page.waitFor(
      `document.querySelector('[data-testid="scenario-bar"] .is-active')?.textContent.trim() === 'E2E Uno'`,
      'the applied scenario chip',
    );
    const deadline = Date.now() + 30_000;
    while (!(await ev(`return d.body.innerText.includes('One');`).catch(() => false))) {
      if (Date.now() > deadline) fail(`${label}: the canvas did not show the applied scenario`);
      await sleep(400);
    }
    await page.waitFor(rowButton('E2E Uno', 'Delete'), 'the first Delete button');
    await page.waitFor(`!(${cardHas('E2E Uno')})`, 'the deleted scenario to disappear');
    await page.waitFor(rowButton('E2E Two', 'Delete'), 'the second Delete button');
    await page.waitFor(cardHas('0 saved'), 'the empty list');
    await sleep(500);
    if (names().length !== 0) fail(`${label}: delete left ${JSON.stringify(names())}`);
    console.log(`${label}: the Scenarios tab renames, applies and deletes scenarios`);

    // (f) A scenario that names a prop the component no longer has applies what fits
    // and says what it skipped.
    await page.waitFor(inspectorTab('Props'), 'the Props tab');
    await saveAs(page, 'E2E Skip', 'Skip Ada');
    await page.waitFor(hasChip('E2E Skip'), 'the scenario to save', 15_000);
    await sleep(500);
    const skipFile = files().find((f) => f.endsWith('.json') && !/\.invalid-\d+\.json$/.test(f));
    const skipJson = JSON.parse(read(skipFile));
    skipJson.scenarios[0].overrides.gonePropForE2e = 1;
    writeFileSync(join(scenarioDir, skipFile), `${JSON.stringify(skipJson, null, 2)}\n`);
    await page.evaluate('location.reload()').catch(() => undefined);
    await sleep(1_500);
    await prepare(page, 'Scenarios');
    await page.waitFor(rowButton('E2E Skip', 'Apply'), 'the Apply button for the edited scenario');
    await page.waitFor(
      `document.body.innerText.includes('1 value not applied: gonePropForE2e')`,
      'the "value not applied" notice',
      15_000,
    );
    console.log(
      `${label}: applying a scenario with a removed prop says which value was not applied`,
    );
  } finally {
    second?.close();
    clean();
  }
}

async function statesChecks(label, page, ev, mode, results) {
  for (const [pseudo, component] of STATE_TARGETS) {
    const row = { label, mode, pseudo, component };
    results.push(row);
    await page.waitFor(selectComponent(component), `selecting ${component}`);
    for (let i = 0; i < 60; i += 1) {
      if (
        await ev(`return !!d.querySelector('[data-snoop-src*="${component}.tsx"]');`).catch(
          () => false,
        )
      )
        break;
      await sleep(500);
    }
    await page.waitFor(toolReady('Inspect'), 'the agent to connect', 60_000);
    await sleep(1_500);
    await page.evaluate(clickButtonIn('.inspector', 'Properties'));
    await sleep(200);
    await page.evaluate(
      `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'States'); if (b) b.click(); return !!b; })()`,
    );
    await page
      .waitFor(`!!document.querySelector('.pseudo-toggle')`, 'the States panel', 15_000)
      .catch(() => undefined);
    await ev(
      `window.__snoopProbe = undefined; for (const e of d.querySelectorAll('[data-snoop-pseudo]')) e.removeAttribute('data-snoop-pseudo'); return true;`,
    ).catch(() => undefined);
    if (!(await page.evaluate(clickPseudo(pseudo)))) {
      row.result = 'no checkbox';
      if (report)
        console.log(
          'DEBUG',
          await page.evaluate(`document.querySelector('.inspector')?.innerText.slice(0, 300)`),
        );
      continue;
    }
    await sleep(1_200);
    row.checked = await page.evaluate(pseudoCheckbox(pseudo));
    row.tagged = await ev(
      `return d.querySelectorAll('[data-snoop-src]').length + ' ' + (d.querySelector('[data-snoop-src*="'+${JSON.stringify(component)}+'"]')?.getAttribute('data-snoop-src') ?? 'none') + ' ' + location.pathname;`,
    );
    row.attr = await ev(
      `const e = d.querySelector('[data-snoop-pseudo]'); return e ? e.getAttribute('data-snoop-pseudo') : null;`,
    );
    const on = await ev(STYLE_PROBE);
    await page.evaluate(clickPseudo(pseudo));
    await sleep(1_200);
    const off = await ev(STYLE_PROBE);
    row.attrOff = await ev(`return !d.querySelector('[data-snoop-pseudo]');`);
    row.changed = on !== null && on !== off;
    row.on = on;
    row.off = off;
    row.variants = await page.evaluate(statesText('Detected Variants', '.variant-list'));
    row.classes = await page.evaluate(statesText('Element Classes', '.class-list'));
  }
}

async function variantChecks(label, page, mode, results) {
  await page.waitFor(selectComponent('Button'), 'selecting Button');
  await sleep(2_500);
  await page.evaluate(clickButtonIn('.inspector', 'Properties'));
  await sleep(200);
  await page.evaluate(
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'States'); if (b) b.click(); return !!b; })()`,
  );
  await sleep(500);
  results.push({
    label,
    mode,
    variantsOf: 'Button',
    variants: await page.evaluate(statesText('Detected Variants', '.variant-list')),
    classes: await page.evaluate(statesText('Element Classes', '.class-list')),
  });
}

async function viewportChecks(label, page, mode, results) {
  const row = { label, mode, viewports: {} };
  results.push(row);
  await page.evaluate(clickButtonIn('.inspector', 'Properties'));
  await sleep(200);
  await page.evaluate(
    `(() => { const b = [...document.querySelectorAll('.inspector .segmented-item')].find((b) => b.textContent.trim() === 'States'); if (b) b.click(); return !!b; })()`,
  );
  await sleep(300);
  for (const width of [375, 768, 1024, 1440]) {
    await page.evaluate(
      `(() => { const b = [...document.querySelectorAll('.viewport-btn')].find((b) => b.textContent.includes('${width}px')); if (b) b.click(); return !!b; })()`,
    );
    await sleep(400);
    row.viewports[width] = await page.evaluate(
      `Math.round(document.querySelector('iframe').getBoundingClientRect().width)`,
    );
  }
  await page.evaluate(
    `(() => { const i = document.getElementById('custom-width'); if (!i) return false; i.value = '600'; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`,
  );
  await sleep(400);
  row.viewports.custom600 = await page.evaluate(
    `Math.round(document.querySelector('iframe').getBoundingClientRect().width)`,
  );
}

function finishStates(results) {
  const problems = [];
  for (const r of results) {
    if (r.variantsOf) {
      console.log(`${r.label} ${r.mode} Button variants=[${r.variants}] classes=[${r.classes}]`);
      if (!/variant-primary/.test(r.variants)) {
        problems.push(`${r.label} ${r.mode}: Button variants not detected (${r.variants})`);
      }
      continue;
    }
    if (r.viewports) {
      console.log(`${r.label} ${r.mode} viewports: ${JSON.stringify(r.viewports)}`);
      for (const [w, got] of Object.entries(r.viewports)) {
        const want = w === 'custom600' || w === 'kept' ? 600 : Number(w);
        if (got !== want) problems.push(`${r.label} ${r.mode}: viewport ${w} gave ${got}px`);
      }
      continue;
    }
    console.log(
      `${r.label} ${r.mode} :${r.pseudo} on ${r.component}: checked=${r.checked} attr=${r.attr} changed=${r.changed} tagged=${r.tagged} reverted=${r.attrOff} variants=[${r.variants}] classes=[${r.classes}]`,
    );
    if (!r.checked)
      problems.push(`${r.label} ${r.mode} :${r.pseudo}: checkbox did not stay checked`);
    if (!r.attr)
      problems.push(`${r.label} ${r.mode} :${r.pseudo}: no data-snoop-pseudo on the element`);
    if (!r.changed)
      problems.push(`${r.label} ${r.mode} :${r.pseudo}: computed style did not change`);
    if (!r.attrOff) problems.push(`${r.label} ${r.mode} :${r.pseudo}: attribute not cleared`);
  }
  if (problems.length > 0 && !report) fail(`States menu:\n  ${problems.join('\n  ')}`);
  if (problems.length > 0) console.log(`(report mode) ${problems.length} states problems`);
}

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
    await page.waitFor(selectComponent('PostMeta'), 'selecting PostMeta');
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
    if (!picked) fail('no low-contrast element in the PostMeta canvas');
    await page.waitFor(clickButtonIn('.inspector', 'Quality'), 'the Quality tab');
    await page.waitFor(inspectorHas('a11y/contrast'), 'an a11y/contrast finding', 20_000);
    console.log(
      `vite: a11y/contrast in Quality (${await page.evaluate(inspectorLines('/contrast/i'))})`,
    );
    await page.evaluate(pressTool('Inspect'));

    // render/error in the App view after the demo's boundary catches an error.
    await page.waitFor(selectComponent('TranslatePost'), 'selecting TranslatePost');
    await page.waitFor(showView('App'), 'the App view');
    await page.waitFor(
      inFrame(
        "return [...d.querySelectorAll('button')].some((b) => b.textContent.includes('Translate post'));",
      ),
      'the app with the Translate post button',
      30_000,
    );
    await sleep(2_000);
    await page.evaluate(
      inFrame(
        "[...d.querySelectorAll('button')].find((b) => b.textContent.includes('Translate post')).click(); return true;",
      ),
    );
    await page.waitFor(
      inFrame("return !!d.querySelector('[data-snoop-error-boundary][data-snoop-src]');"),
      'the error boundary fallback',
    );
    await page.waitFor(clickButtonIn('.inspector', 'Quality'), 'the Quality tab');
    await page.waitFor(inspectorHas('render/error'), 'a render/error finding', 30_000);
    console.log('vite: render/error in Quality');

    const results = [];
    const viteEv = (body) => page.evaluate(inFrame(body));
    await page.waitFor(showView('Canvas'), 'the Canvas view');

    // TrendsPanel throws without ThemeProvider and DataProvider: it renders
    // only because the canvas applied the wrappers from snoop.config.ts.
    await page.waitFor(selectComponent('TrendsPanel'), 'selecting TrendsPanel');
    await page.waitFor(
      inFrame(
        "return !!d.querySelector('[data-theme=\"light\"]') && d.body.getAttribute('data-snoop-canvas-providers') === '[\"ThemeProvider\",\"DataProvider\"]' && d.body.getAttribute('data-snoop-canvas-provider-errors') === '[]' && d.body.innerText.includes('Trends for you');",
      ),
      'TrendsPanel in the canvas with its wrappers applied',
      30_000,
    );
    console.log('vite: the canvas applies the configured providers (ThemeProvider, DataProvider)');
    await providersUiChecks('vite', page);
    await storybookChecks('vite', page);
    await propControlsChecks('vite', page, viteEv, { logCalls: true });

    await compareStatesChecks('vite', page);
    await scenarioChecks('vite', page, viteEv, join(root, 'examples', 'demo-vite'));
    await scenarioRobustnessChecks(
      'vite',
      chrome,
      page,
      viteEv,
      join(root, 'examples', 'demo-vite'),
    );
    await statesChecks('vite', page, viteEv, 'canvas', results);
    await variantChecks('vite', page, 'canvas', results);
    await viewportChecks('vite', page, 'canvas', results);
    await page.waitFor(showView('App'), 'the App view');
    await sleep(2_000);
    await statesChecks('vite', page, viteEv, 'app', results);
    await viewportChecks('vite', page, 'app', results);
    // The width belongs to the dashboard, so it survives a view switch.
    await page.waitFor(showView('Canvas'), 'the Canvas view');
    await sleep(500);
    results.push({
      label: 'vite',
      mode: 'switch',
      viewports: {
        kept: await page.evaluate(
          `Math.round(document.querySelector('iframe').getBoundingClientRect().width)`,
        ),
      },
    });
    finishStates(results);
    page.close();
    await lazyChunkChecks('vite', chrome, `${base}/ui/`);
  } catch (error) {
    console.error(`--- Vite output ---\n${vite.log().split('\n').slice(-30).join('\n')}`);
    throw error;
  } finally {
    stop(vite.child);
  }
}

/**
 * The Next dashboard is served through the app origin, so its iframes are
 * same-origin and Chrome gives them no CDP target. Evaluate inside the iframe
 * whose URL contains `fragment` through the dashboard page instead.
 */
async function sameOriginFrame(page, fragment, timeout = 90_000) {
  const find = `[...document.querySelectorAll('iframe')].find((f) => { try { return f.contentWindow.location.href.includes(${JSON.stringify(fragment)}); } catch { return false; } })`;
  await page.waitFor(`!!(${find})`, `an iframe for ${fragment}`, timeout);
  const evaluate = (expression) =>
    page.evaluate(
      `(() => { const f = ${find}; if (!f) throw new Error('iframe gone'); return f.contentWindow.eval(${JSON.stringify(expression)}); })()`,
    );
  const waitFor = async (expression, label, wait = 20_000) => {
    const deadline = Date.now() + wait;
    while (Date.now() < deadline) {
      if (await evaluate(expression).catch(() => false)) return;
      await sleep(200);
    }
    fail(`timed out waiting for ${label}`);
  };
  return { evaluate, waitFor, close() {} };
}

async function nextChecks(chrome) {
  const appPort = await freePort();
  // The demo's layout loads the agent from its own origin, so any Snoop port works.
  const snoopPort = Number(process.env.SNOOP_PORT ?? (await freePort()));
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
    await fetch(`http://localhost:${appPort}/`).catch(() => undefined);
    // The dashboard is served through the app origin: same origin as its iframes.
    const page = await chrome.open(`http://localhost:${appPort}/ui/`);
    await page.waitFor(
      "document.querySelectorAll('.tree-item-select').length > 3",
      'the component tree',
      60_000,
    );
    const origin = await page.evaluate('location.origin');
    if (origin !== `http://localhost:${appPort}`) fail(`the dashboard origin was ${origin}`);

    // The Canvas view loads the app's own dev-only canvas route for the selection.
    await page.waitFor(selectComponent('Card'), 'selecting Card');
    const canvas = await sameOriginFrame(page, '/snoop-canvas');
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

    // TrendsPanel throws without ThemeProvider and DataProvider: it renders
    // only because the canvas applied the wrappers from snoop.config.ts.
    await page.waitFor(selectComponent('TrendsPanel'), 'selecting TrendsPanel');
    const wrapped = await sameOriginFrame(page, '/snoop-canvas');
    await wrapped.waitFor(
      `(() => document.querySelector('[data-snoop-canvas-root] [data-theme="light"]') !== null
        && document.body.getAttribute('data-snoop-canvas-providers') === '["ThemeProvider","DataProvider"]'
        && document.body.getAttribute('data-snoop-canvas-provider-errors') === '[]'
        && document.querySelector('[data-snoop-canvas-root]').innerText.includes('Trends for you'))()`,
      'TrendsPanel in the canvas with its wrappers applied',
      90_000,
    );
    console.log(
      `next${turbo.length ? ' (turbopack)' : ''}: the canvas applies the configured providers (ThemeProvider, DataProvider)`,
    );
    wrapped.close();
    await providersUiChecks(`next${turbo.length ? ' (turbopack)' : ''}`, page);
    // The canvas iframe navigates per component, so attach on every call.
    const propsEv = async (body) => {
      const target = await sameOriginFrame(page, '/snoop-canvas', 30_000);
      return target.evaluate(`(() => { const d = document; ${body} })()`);
    };
    await propControlsChecks(`next${turbo.length ? ' (turbopack)' : ''}`, page, propsEv, {
      logCalls: false,
    });

    // demo-next has no Storybook: the tab explains that and shows the setup
    // command to copy. Snoop runs nothing.
    await page.waitFor(showView('Storybook'), 'the Storybook tab');
    await page.waitFor(
      `!!document.querySelector('[data-testid="storybook-not-found"]') && (document.querySelector('[data-testid="storybook-command"]')?.textContent ?? '') === 'pnpm dlx storybook@latest init'`,
      'the Storybook not found state with the setup command',
      15_000,
    );
    await page.waitFor(showView('Canvas'), 'the Canvas view');
    console.log(
      `next${turbo.length ? ' (turbopack)' : ''}: the Storybook tab shows "Storybook not found" and the setup command`,
    );

    // Story args reach the Next canvas by story id through the /__snoop proxy.
    await page.waitFor(selectComponent('Card'), 'selecting Card');
    await page.waitFor(showView('Storybook'), 'the Storybook tab');
    await storyArgsChecks(`next${turbo.length ? ' (turbopack)' : ''}`, page, {
      file: join(root, 'examples/demo-next/src/components/Args.stories.tsx'),
      importPath: './Card',
      component: 'Card',
      chipCount: 2,
      manualRescan: true,
    });
    await page.waitFor(showView('Canvas'), 'the Canvas view');
    await slowCanvasChecks(`next${turbo.length ? ' (turbopack)' : ''}`, page, {
      file: join(root, 'examples/demo-next/src/components/SlowBox.tsx'),
      clientDirective: "'use client';\n",
      manualRescan: true,
    });

    await page.waitFor(showView('App'), 'the App view');
    await page.waitFor("!!document.querySelector('iframe')", 'the app iframe');
    await page.evaluate(
      `document.querySelector('iframe').src = 'http://localhost:${appPort}/?e2e=app'`,
    );

    // The iframe shares the dashboard origin; it is still driven through its own target.
    const frame = await sameOriginFrame(page, '?e2e=app');
    await frame.waitFor(
      '!!document.querySelector(\'button[data-demo="post-more"][data-snoop-src]\')',
      'the a11y page',
      90_000,
    );
    await page.waitFor(toolReady('Inspect'), 'the agent to connect', 30_000);
    await page.evaluate(pressTool('Inspect'));
    await sleep(1_000);
    await frame.evaluate(
      "document.querySelector('button[data-demo=\"post-more\"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))",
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
    const back = await sameOriginFrame(page, '/snoop-canvas');
    await back.waitFor(
      '!!document.querySelector(\'[data-snoop-canvas-root] [data-snoop-src*="Card.tsx"]\')',
      'Card in the canvas after returning from App',
      60_000,
    );
    console.log('next: back from App to Canvas');
    back.close();

    const results = [];
    // The canvas iframe navigates per component, so attach on every call.
    const nextEv = (fragment) => async (body) => {
      const target = await sameOriginFrame(page, fragment, 30_000);
      try {
        return await target.evaluate(`(() => { const d = document; ${body} })()`);
      } finally {
        target.close();
      }
    };
    await compareStatesChecks('next', page);
    await scenarioChecks(
      `next${turbo.length ? ' (turbopack)' : ''}`,
      page,
      nextEv('/snoop-canvas'),
      join(root, 'examples', 'demo-next'),
    );
    await scenarioRobustnessChecks(
      `next${turbo.length ? ' (turbopack)' : ''}`,
      chrome,
      page,
      nextEv('/snoop-canvas'),
      join(root, 'examples', 'demo-next'),
    );
    await statesChecks('next', page, nextEv('/snoop-canvas'), 'canvas', results);
    await variantChecks('next', page, 'canvas', results);
    await viewportChecks('next', page, 'canvas', results);
    await page.waitFor(showView('App'), 'the App view');
    await page.evaluate(
      `document.querySelector('iframe').src = 'http://localhost:${appPort}/?e2e=app2'`,
    );
    const appFrame = await sameOriginFrame(page, '?e2e=app2');
    await appFrame.waitFor("!!document.querySelector('[data-snoop-src]')", 'the app', 90_000);
    await sleep(2_000);
    await statesChecks('next', page, nextEv('?e2e=app2'), 'app', results);
    await viewportChecks('next', page, 'app', results);
    appFrame.close();
    finishStates(results);
    page.close();
    await lazyChunkChecks(
      `next${turbo.length ? ' (turbopack)' : ''}`,
      chrome,
      `http://localhost:${appPort}/ui/`,
    );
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
