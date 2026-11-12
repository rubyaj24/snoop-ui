import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

let output;
try {
  output = execFileSync('pnpm', ['licenses', 'list', '--json', '--prod'], {
    cwd: root,
    encoding: 'utf8',
  });
} catch (error) {
  console.error('Could not read the production license list. Run pnpm install first.');
  if (error instanceof Error) {
    console.error(error.message);
  }
  process.exit(1);
}

const parsed = JSON.parse(output);
const entries = [];

if (Array.isArray(parsed)) {
  for (const item of parsed) {
    entries.push({ license: item.license ?? 'UNKNOWN', name: item.name ?? '(unknown)' });
  }
} else {
  for (const [license, packages] of Object.entries(parsed)) {
    for (const item of Array.isArray(packages) ? packages : []) {
      entries.push({ license, name: item.name ?? '(unknown)' });
    }
  }
}

function isForbidden(expression) {
  const alternatives = String(expression).split(/\s+OR\s+/i);
  return alternatives.every((alternative) => /\b(A?GPL|SSPL)\b/i.test(alternative));
}

const violations = entries.filter((entry) => isForbidden(entry.license));

if (violations.length > 0) {
  console.error('Forbidden production licenses found:');
  for (const violation of violations) {
    console.error(`  - ${violation.name}: ${violation.license}`);
  }
  process.exit(1);
}

console.log(`License check passed for ${entries.length} production package(s).`);
