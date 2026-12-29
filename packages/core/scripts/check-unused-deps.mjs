// Fails when a published package lists a runtime dependency that none of its
// source or entry files reference. Unused dependencies cost every user install
// size and supply-chain surface, and no linter catches them.
//
// A dependency counts as used when a quoted module specifier for it (the name
// or a subpath, e.g. 'pkg' or 'pkg/sub') appears in a source or entry file.
// That covers static and dynamic imports, require and require.resolve.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..');
const packagesDir = join(root, 'packages');
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', 'tests', 'docs', 'scripts']);
const CONFIG_FILE = /^(?:tsup|vite|vitest)\..*config\./;

function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) files.push(...sourceFiles(path));
    } else if (SOURCE.test(entry) && !CONFIG_FILE.test(entry)) {
      files.push(path);
    }
  }
  return files;
}

function escape(name) {
  return name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

const problems = [];
let checked = 0;

for (const name of readdirSync(packagesDir).sort()) {
  const manifestPath = join(packagesDir, name, 'package.json');
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.private) continue;

  const text = sourceFiles(join(packagesDir, name))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

  for (const dependency of Object.keys(manifest.dependencies ?? {})) {
    checked += 1;
    const specifier = new RegExp(`['"\`]${escape(dependency)}(?:/[^'"\`]*)?['"\`]`);
    if (!specifier.test(text)) {
      problems.push(
        `${relative(root, manifestPath)}: "${dependency}" is listed in dependencies but never imported`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error(`Unused dependency check failed with ${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(`Unused dependency check passed for ${checked} dependencies of published packages.`);
