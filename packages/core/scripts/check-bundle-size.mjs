import { gzipSync } from 'node:zlib';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Bundle budgets from `handbook.md`: the runtime agent and the dashboard ship in
 * dev only, but they still have to stay small. The build fails when a budget is
 * exceeded.
 */
const repoRoot = resolve(import.meta.dirname, '..', '..', '..');
const maxRawBytes = 1024;

const budgets = [
  {
    name: 'runtime agent',
    max: 40 * maxRawBytes,
    files: ['packages/runtime/dist/agent.js'],
  },
  {
    name: 'next agent',
    max: 40 * maxRawBytes,
    files: ['packages/adapter-next/dist/agent/agent.js'],
  },
  {
    name: 'dashboard javascript',
    max: 150 * maxRawBytes,
    files: await javascriptAssets(),
  },
  {
    name: 'dashboard css',
    max: 60 * maxRawBytes,
    files: await cssAssets(),
  },
];

async function javascriptAssets() {
  return assetFiles('.js');
}

async function cssAssets() {
  return assetFiles('.css');
}

async function assetFiles(extension) {
  const directory = join(repoRoot, 'packages', 'adapter-vite', 'dist', 'client', 'assets');

  try {
    const entries = await readdir(directory);
    return entries
      .filter((entry) => entry.endsWith(extension) && !entry.endsWith('.map'))
      .map((entry) => join('packages', 'adapter-vite', 'dist', 'client', 'assets', entry));
  } catch {
    return [];
  }
}

let failed = false;

for (const budget of budgets) {
  if (budget.files.length === 0) {
    console.error(`Missing ${budget.name}: no files found. Run pnpm build first.`);
    failed = true;
    continue;
  }

  let raw = 0;
  let gzip = 0;

  for (const file of budget.files) {
    const contents = await readFile(join(repoRoot, file));
    raw += contents.byteLength;
    gzip += gzipSync(contents).byteLength;
  }

  const status = raw > budget.max ? 'FAIL' : 'ok';
  const line = `${budget.name}: ${format(raw)} raw, ${format(gzip)} gzip (budget ${format(budget.max)}) ${status}`;

  if (raw > budget.max) {
    failed = true;
    console.error(line);

    for (const file of budget.files) {
      const contents = await readFile(join(repoRoot, file));
      console.error(`  - ${file}: ${format(contents.byteLength)}`);
    }

    continue;
  }

  console.log(line);
}

if (failed) {
  process.exit(1);
}

function format(bytes) {
  return `${(bytes / maxRawBytes).toFixed(1)} kB`;
}
