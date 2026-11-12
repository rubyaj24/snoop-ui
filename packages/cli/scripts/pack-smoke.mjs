import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

if (!existsSync(join(root, 'dist/cli.js'))) {
  console.error('Build the package before running the pack smoke test: pnpm build');
  process.exit(1);
}
if (!existsSync(join(root, 'dist/cli.js'))) {
  console.error('Build the package before running the pack smoke test: pnpm build');
  process.exit(1);
}
if (!existsSync(join(root, 'dist/cli.js'))) {
  console.error('Build the package before running the pack smoke test: pnpm build');
  process.exit(1);
}
if (!existsSync(join(root, 'dist/cli.js'))) {
  console.error('Build the package before running the pack smoke test: pnpm build');
  process.exit(1);
}

const tempDirectory = mkdtempSync(join(tmpdir(), 'snoop-pack-'));

try {
  const packOutput = execFileSync('npm', ['pack', '--pack-destination', tempDirectory, '--json'], {
    cwd: root,
    encoding: 'utf8',
  });
  const [packed] = JSON.parse(packOutput);
  const tarball = join(tempDirectory, packed.filename);
  const consumer = join(tempDirectory, 'consumer');

  mkdirSync(consumer, { recursive: true });
  writeFileSync(
    join(consumer, 'package.json'),
    `${JSON.stringify({ name: 'snoop-pack-consumer', private: true, type: 'module' }, null, 2)}\n`,
    'utf8',
  );

  execFileSync(
    'npm',
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps', tarball],
    { cwd: consumer, stdio: 'inherit' },
  );

  execFileSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "import('snoop-ui').then((m) => { if (typeof m.defineConfig !== 'function') throw new Error('missing defineConfig'); })",
    ],
    { cwd: consumer, stdio: 'inherit' },
  );

  execFileSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "import('snoop-ui/vite').then((m) => { const plugin = (m.default ?? m.snoop)(); if (plugin.name !== 'snoop-ui') throw new Error('bad plugin export'); })",
    ],
    { cwd: consumer, stdio: 'inherit' },
  );

  const cli = join(consumer, 'node_modules/snoop-ui/dist/cli.js');
  execFileSync('node', [cli, '--help'], { cwd: consumer, stdio: 'inherit' });
  execFileSync('node', [cli, '--version'], { cwd: consumer, stdio: 'inherit' });

  console.log('Pack smoke test passed.');
} finally {
  rmSync(tempDirectory, { recursive: true, force: true });
}
