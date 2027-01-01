import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appDir = join(root, 'examples/demo-next');
const distDir = join(appDir, '.next');

const forbidden = [
  'data-snoop-src',
  '/__snoop/agent.js',
  '127.0.0.1:4123',
  '@snoopui/core',
  'snoop-ui/next',
  // The dev-only canvas route and its generated module.
  'snoop-canvas',
  'next-canvas',
  'SnoopCanvas',
  // The dev-only same-origin proxy rewrites.
  '/__snoop',
];

rmSync(distDir, { recursive: true, force: true });

// `--turbopack` or `--webpack` picks the bundler; without either, Next's default
// is used (webpack on Next 15, Turbopack on Next 16). `next build --webpack`
// exists from Next 16 and `--turbopack` from 15.5. On Next 15 webpack is already
// the default, so the webpack check runs the default build there.
const nextPackage = createRequire(join(appDir, 'package.json'))('next/package.json');
const [nextMajor = 0, nextMinor = 0] = String(nextPackage.version).split('.').map(Number);
const requested = process.argv
  .slice(2)
  .filter((arg) => arg === '--turbopack' || arg === '--webpack');

if (requested.includes('--turbopack') && (nextMajor < 15 || (nextMajor === 15 && nextMinor < 5))) {
  throw new Error(`next build --turbopack needs Next 15.5 or newer; found ${nextPackage.version}.`);
}

const bundler = requested.filter((arg) => arg !== '--webpack' || nextMajor >= 16);

if (bundler.length < requested.length) {
  console.log(
    `Next ${nextPackage.version} has no --webpack flag; webpack is its default bundler, so building with defaults.`,
  );
}

const build = spawnSync('pnpm', ['exec', 'next', 'build', ...bundler], {
  cwd: appDir,
  env: { ...process.env, NODE_ENV: 'production' },
  encoding: 'utf8',
});

if (build.status !== 0) {
  process.stdout.write(build.stdout ?? '');
  process.stderr.write(build.stderr ?? '');
  throw new Error(`next build failed with exit code ${build.status}`);
}

const offenders = [];
const scanned = [];

for (const directory of [join(distDir, 'static'), join(distDir, 'server', 'app')]) {
  scan(directory);
}

// The instrumentation hook must compile to a no-op in production. If a user
// forgets the NODE_ENV guard, the Snoop import survives and this catches it.
scanFile(join(distDir, 'server', 'instrumentation.js'));

// The dev proxy rewrites must not reach the production routes manifest.
for (const name of ['routes-manifest.json']) {
  scanFile(join(distDir, name));
}

assert.equal(
  offenders.length,
  0,
  `Snoop code or source tags leaked into the production build:\n${offenders
    .map((entry) => `  ${entry.file}: ${entry.needle}`)
    .join('\n')}`,
);

console.log(
  `Next production check passed: ${scanned.length} files scanned, no Snoop tags, agent URL, or adapter code in the build output.`,
);

function scan(directory) {
  let entries;

  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      scan(path);
      continue;
    }

    if (!/\.(?:html|js|json|rsc|txt)$/.test(entry.name)) {
      continue;
    }

    scanFile(path);
  }
}

function scanFile(path) {
  let contents;

  try {
    if (!statSync(path).isFile()) return;
    contents = readFileSync(path, 'utf8');
  } catch {
    return;
  }

  scanned.push(path);

  for (const needle of forbidden) {
    if (contents.includes(needle)) {
      offenders.push({ file: path.slice(root.length + 1), needle });
    }
  }
}
