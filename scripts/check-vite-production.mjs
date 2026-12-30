// Builds the Vite demos for production and fails if any Snoop code, source tag
// or endpoint reaches the output. Covers the newest (demo-vite, Vite 8) and the
// oldest (demo-legacy, Vite 6.3.1) supported Vite. AGENTS.md: dev-only.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const apps = ['examples/demo-vite', 'examples/demo-legacy'];
const forbidden = [
  'data-snoop-src',
  '/__snoop/',
  'virtual:snoop',
  'snoop-agent',
  '@snoopui/',
  'snoop-ui/vite',
];

function files(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const problems = [];
let scanned = 0;

for (const app of apps) {
  const appDir = join(root, app);
  const distDir = join(appDir, 'dist');
  rmSync(distDir, { recursive: true, force: true });

  const build = spawnSync('pnpm', ['exec', 'vite', 'build'], {
    cwd: appDir,
    env: { ...process.env, NODE_ENV: 'production' },
    encoding: 'utf8',
  });
  if (build.status !== 0 || !existsSync(distDir)) {
    process.stdout.write(build.stdout ?? '');
    process.stderr.write(build.stderr ?? '');
    throw new Error(`vite build failed in ${app} with exit code ${build.status}`);
  }

  for (const file of files(distDir)) {
    if (!/\.(?:html|js|mjs|css|map)$/.test(file)) continue;
    scanned += 1;
    const text = readFileSync(file, 'utf8');
    for (const marker of forbidden) {
      if (text.includes(marker)) problems.push(`${relative(root, file)} contains "${marker}"`);
    }
  }
}

if (problems.length > 0) {
  console.error('Vite production check failed: Snoop must not reach a production build.');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  `Vite production check passed: ${scanned} files in ${apps.length} builds, no Snoop tags, endpoints or code.`,
);
