import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { evaluate, format, initialScriptNames, kb, measure, summary } from './bundle-budgets.mjs';

/**
 * Bundle budgets: the runtime agent and the dashboard ship in dev only, but
 * they still have to stay small. The build fails when a budget is exceeded.
 *
 * The dashboard JavaScript has two budgets. "Initial load" is what `/ui`
 * fetches on first paint (the scripts named in `index.html`); "total" is every
 * emitted chunk, so lazy loading moves code out of the first load but can never
 * make it free. Raise a budget in the same change as the feature that needs it,
 * with the measured numbers in the AGENTS.md decision log.
 */
const repoRoot = resolve(import.meta.dirname, '..', '..', '..');
const clientDir = join('packages', 'adapter-vite', 'dist', 'client');
const assetsDir = join(clientDir, 'assets');

const javascript = await assetFiles('.js');
const initial = await initialFiles(javascript);

const budgets = [
  {
    name: 'runtime agent',
    maxRaw: kb(40),
    maxGzip: kb(11),
    files: ['packages/runtime/dist/agent.js'],
  },
  {
    name: 'next agent',
    maxRaw: kb(40),
    maxGzip: kb(11),
    files: ['packages/adapter-next/dist/agent/agent.js'],
  },
  {
    name: 'dashboard javascript (initial load)',
    maxRaw: kb(160),
    maxGzip: kb(50),
    files: initial,
  },
  {
    name: 'dashboard javascript (total)',
    maxRaw: kb(200),
    // Raised 62 -> 70 kB for the 0.7 alpha (2026-12). Lazy-loaded features count toward the total.
    // Follow-up: move ~8 kB of core provenance/containment code out of the browser, merge CSS selectors.
    maxGzip: kb(70),
    files: javascript,
  },
  {
    name: 'dashboard css',
    maxRaw: kb(60),
    maxGzip: kb(12),
    files: await assetFiles('.css'),
  },
];

let failed = false;

for (const budget of budgets) {
  if (budget.files.length === 0) {
    console.error(`Missing ${budget.name}: no files found. Run pnpm build first.`);
    failed = true;
    continue;
  }

  const contents = new Map();
  try {
    for (const file of budget.files) {
      contents.set(file, await readFile(join(repoRoot, file)));
    }
  } catch {
    console.error(`Missing ${budget.name}: a built file is not readable. Run pnpm build first.`);
    failed = true;
    continue;
  }

  const result = measure(budget.files, contents);
  const problems = evaluate(budget, result);
  const line = summary(budget, result, problems);

  if (problems.length === 0) {
    console.log(line);
    continue;
  }

  failed = true;
  console.error(line);
  for (const problem of problems) {
    console.error(`  ${budget.name} is too large: ${problem}.`);
  }
  for (const { file, raw } of result.sizes.toSorted((a, b) => b.raw - a.raw)) {
    console.error(`  - ${file}: ${format(raw)}`);
  }
}

if (failed) {
  process.exit(1);
}

async function assetFiles(extension) {
  try {
    const entries = await readdir(join(repoRoot, assetsDir));
    return entries
      .filter((entry) => entry.endsWith(extension))
      .sort()
      .map((entry) => join(assetsDir, entry));
  } catch {
    return [];
  }
}

async function initialFiles(allScripts) {
  let html;
  try {
    html = await readFile(join(repoRoot, clientDir, 'index.html'), 'utf8');
  } catch {
    return [];
  }

  const names = new Set(initialScriptNames(html));
  return allScripts.filter((file) => names.has(file.split(/[\\/]/).pop()));
}
