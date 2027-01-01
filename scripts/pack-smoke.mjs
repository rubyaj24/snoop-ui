// Pack smoke test: install the packed @snoopui/* tarballs into a fresh Vite +
// React app outside the workspace, start its dev server, and check that `/ui`,
// the session API, and the runtime agent all work from a real install.
//
// The browser step loads the app in headless Chrome and waits for the agent to
// connect. It skips locally when no Chrome is found and fails in CI.
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const packages = ['core', 'runtime', 'adapter-vite', 'adapter-next', 'cli', 'snoop-ui'];
const rootPackage = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const devVersions = rootPackage.devDependencies;

// SNOOP_SMOKE_VITE pins the consumer's Vite (e.g. 6.3.1, the oldest supported
// version). @vitejs/plugin-react 6 needs Vite 8, so older Vite gets plugin-react 5.
const viteVersion = process.env.SNOOP_SMOKE_VITE || devVersions.vite;
const viteMajor = Number(/\d+/.exec(viteVersion)?.[0]);
const pluginReactVersion = viteMajor >= 8 ? '^6.0.0' : '^5.2.0';

for (const name of [
  'runtime/dist/agent.js',
  'adapter-vite/dist/vite.js',
  'adapter-vite/dist/client/index.html',
]) {
  if (!existsSync(join(root, 'packages', name))) {
    fail(`Missing packages/${name}. Run pnpm build before the pack smoke test.`);
  }
}

const temp = mkdtempSync(join(tmpdir(), 'snoop-pack-'));
const consumer = join(temp, 'consumer');
let vite;
let chrome;

try {
  const tarballs = {};

  for (const name of packages) {
    const output = execFileSync('pnpm', ['pack', '--pack-destination', temp, '--json'], {
      cwd: join(root, 'packages', name),
      encoding: 'utf8',
    });
    const packed = JSON.parse(output);
    const info = Array.isArray(packed) ? packed[0] : packed;
    tarballs[info.name] = `file:${resolve(temp, info.filename)}`;
  }

  writeConsumer(tarballs);

  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], {
    cwd: consumer,
    stdio: 'inherit',
  });

  const installed = JSON.parse(
    readFileSync(join(consumer, 'node_modules', 'vite', 'package.json'), 'utf8'),
  ).version;
  console.log(`Consumer app runs Vite ${installed}.`);

  // The CLI runs from the install: help, version, and a scan that writes the manifest.
  const snoopBin = join(consumer, 'node_modules', '.bin', 'snoop');
  execFileSync(snoopBin, ['--help'], { cwd: consumer, stdio: 'pipe' });
  const cliVersion = execFileSync(snoopBin, ['--version'], { cwd: consumer, encoding: 'utf8' });
  const expectedVersion = JSON.parse(
    readFileSync(join(root, 'packages', 'cli', 'package.json'), 'utf8'),
  ).version;
  if (!cliVersion.includes(expectedVersion)) {
    fail(`snoop --version printed "${cliVersion.trim()}", expected ${expectedVersion}.`);
  }
  // `snoop init` writes a config that imports `defineConfig` from 'snoop-ui';
  // the scan then has to load it.
  execFileSync(snoopBin, ['init', '--yes'], { cwd: consumer, stdio: 'pipe' });
  if (!existsSync(join(consumer, 'snoop.config.ts'))) {
    fail('snoop init did not write snoop.config.ts.');
  }
  execFileSync(snoopBin, ['scan'], { cwd: consumer, stdio: 'pipe' });
  const manifest = JSON.parse(readFileSync(join(consumer, '.snoop', 'manifest.json'), 'utf8'));
  if (!manifest.nodes?.some((node) => node.name === 'Hello')) {
    fail('snoop scan did not find the Hello component.');
  }

  // Entry points must work when called, not only import: the Next.js wrapper
  // returns a config in dev and production, and `register` is a function.
  writeFileSync(
    join(consumer, 'next-entry.mjs'),
    [
      "const { withSnoop, register } = await import('snoop-ui/next');",
      "if (typeof register !== 'function') throw new Error('register is not a function');",
      'const config = withSnoop({});',
      "if (process.env.NODE_ENV === 'production') {",
      "  if (config.turbopack?.rules) throw new Error('production config has turbopack rules');",
      "  if (!config.turbopack?.resolveAlias?.['snoop-ui/next']) throw new Error('production config does not alias snoop-ui/next for Turbopack');",
      "  if (typeof config.webpack !== 'function') throw new Error('production config has no webpack hook');",
      '} else {',
      "  if (typeof config.webpack !== 'function') throw new Error('dev config has no webpack hook');",
      "  if (!config.turbopack?.rules) throw new Error('dev config has no turbopack rules');",
      "  if (typeof config.rewrites !== 'function') throw new Error('dev config has no rewrites');",
      '}',
      '',
    ].join('\n'),
  );
  for (const mode of ['development', 'production']) {
    try {
      execFileSync(process.execPath, ['next-entry.mjs'], {
        cwd: consumer,
        stdio: 'pipe',
        env: { ...process.env, NODE_ENV: mode },
      });
    } catch (error) {
      fail(`snoop-ui/next failed in ${mode}: ${String(error.stderr || error.message).trim()}`);
    }
  }

  // A production build with the plugin succeeds and contains nothing from Snoop.
  execFileSync(join(consumer, 'node_modules', '.bin', 'vite'), ['build'], {
    cwd: consumer,
    stdio: 'pipe',
  });
  const built = readdirSync(join(consumer, 'dist'), { recursive: true })
    .map((file) => join(consumer, 'dist', String(file)))
    .filter((file) => /\.(?:js|html|css)$/.test(file))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  for (const marker of ['data-snoop-src', '__snoop', 'snoop-agent', '@snoopui/']) {
    if (built.includes(marker)) {
      fail(`vite build output contains "${marker}"; Snoop must be dev-only.`);
    }
  }

  const port = await freePort();
  const base = `http://localhost:${port}`;
  vite = spawn(
    join(consumer, 'node_modules', '.bin', 'vite'),
    ['--port', String(port), '--strictPort'],
    {
      cwd: consumer,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let viteLog = '';
  vite.stdout.on('data', (chunk) => (viteLog += chunk));
  vite.stderr.on('data', (chunk) => (viteLog += chunk));

  await waitFor(
    async () => (await fetch(`${base}/__snoop/status`)).ok,
    30_000,
    () => viteLog,
  );

  // Dashboard HTML and its assets ship in the adapter tarball.
  const dashboard = await text(`${base}/ui/`);
  const asset = /src="([^"]+\.js)"/.exec(dashboard)?.[1];
  if (!asset) {
    fail('/ui did not return the dashboard HTML.');
  }
  await text(new URL(asset, base).href);

  // The session token is served for the agent.
  const session = JSON.parse(await text(`${base}/__snoop/session`));
  if (typeof session.token !== 'string' || session.token.length === 0) {
    fail('/__snoop/session did not return a token.');
  }

  // The agent module is self-contained: no bare imports the app would have to resolve.
  const agent = await text(`${base}/@id/__x00__virtual:snoop-agent`);
  if (!agent.includes('startAgent')) {
    fail('The runtime agent module is missing; the plugin served the fallback warning.');
  }
  if (/from\s+["'](?:\/@id\/)?@snoopui\//.test(agent)) {
    fail('The runtime agent still imports @snoopui/* packages.');
  }

  await checkAgentInBrowser(base, temp, () => viteLog);

  console.log('Pack smoke test passed.');
} finally {
  await stop(chrome);
  await stop(vite);
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }

  return new Promise((done) => {
    child.once('exit', () => done());
    child.kill();
  });
}

function writeConsumer(tarballs) {
  mkdirSync(join(consumer, 'src'), { recursive: true });

  const manifest = {
    name: 'snoop-pack-consumer',
    private: true,
    type: 'module',
    dependencies: {
      react: devVersions.react,
      'react-dom': devVersions['react-dom'],
    },
    devDependencies: {
      // Users install the short name only; it brings the scoped packages.
      'snoop-ui': tarballs['snoop-ui'],
      '@vitejs/plugin-react': pluginReactVersion,
      vite: viteVersion,
    },
    // Transitive @snoopui/* dependencies point at versions that may not be on
    // the registry yet; force them to the local tarballs.
    overrides: tarballs,
  };

  writeFileSync(join(consumer, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(
    join(consumer, 'vite.config.js'),
    "import snoop from 'snoop-ui/vite';\nimport react from '@vitejs/plugin-react';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [snoop(), react()] });\n",
  );
  writeFileSync(
    join(consumer, 'index.html'),
    '<!doctype html>\n<html><head><title>pack smoke</title></head><body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body></html>\n',
  );
  writeFileSync(
    join(consumer, 'src', 'main.jsx'),
    "import { createRoot } from 'react-dom/client';\nimport { Hello } from './Hello.jsx';\n\ncreateRoot(document.getElementById('root')).render(<Hello />);\n",
  );
  writeFileSync(
    join(consumer, 'src', 'Hello.jsx'),
    'export function Hello() {\n  return <h1 style={{ padding: 16 }}>Hello</h1>;\n}\n',
  );
}

async function checkAgentInBrowser(base, temp, getViteLog) {
  const binary = findChrome();

  if (!binary) {
    if (process.env.CI) {
      fail('No Chrome found for the pack smoke browser step. Set SNOOP_CHROME.');
    }
    console.warn('Skipping the browser step: no Chrome found. Set SNOOP_CHROME to run it.');
    return;
  }

  const debugPort = await freePort();
  chrome = spawn(
    binary,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${join(temp, 'chrome')}`,
      `--remote-debugging-port=${debugPort}`,
      `${base}/`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let chromeLog = '';
  chrome.stdout.on('data', (chunk) => (chromeLog += chunk));
  chrome.stderr.on('data', (chunk) => (chromeLog += chunk));

  await waitFor(
    async () => {
      const status = JSON.parse(await text(`${base}/__snoop/status`));
      return typeof status.agents === 'number' && status.agents > 0;
    },
    20_000,
    () => {
      const tail = (log) => log.trim().split('\n').slice(-20).join('\n') || '(no output)';
      return [
        `The runtime agent never connected from the browser (${binary}).`,
        `Chrome exited: ${chrome.exitCode === null ? 'no, still running' : `yes, code ${chrome.exitCode}`}.`,
        `--- Chrome output ---\n${tail(chromeLog)}`,
        `--- Vite output ---\n${tail(getViteLog())}`,
      ].join('\n');
    },
  );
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
      // Not on PATH; try the next one.
    }
  }

  return undefined;
}

async function text(url) {
  const response = await fetch(url, { headers: { Accept: 'text/html,application/json,*/*' } });
  if (!response.ok) {
    fail(`${url} returned ${response.status}.`);
  }
  return response.text();
}

async function waitFor(check, timeout, describe) {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    try {
      if (await check()) return;
    } catch {
      // Not ready yet.
    }
    await new Promise((done) => setTimeout(done, 250));
  }

  fail(`Timed out. ${describe()}`);
}

function freePort() {
  return new Promise((done, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

function fail(message) {
  throw new Error(`[pack-smoke] ${message}`);
}
