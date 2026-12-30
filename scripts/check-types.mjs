// Checks that every published package's types resolve for ESM consumers, using
// @arethetypeswrong/cli on the tarball users actually install. Packing goes
// through `pnpm pack` so `workspace:*` versions are rewritten as on publish.
// `@snoopui/runtime` is skipped: it is a browser file served to the page and
// ships no types.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const packages = ['snoop-ui', 'core', 'cli', 'adapter-vite', 'adapter-next'];
const out = mkdtempSync(join(tmpdir(), 'snoop-attw-'));
const attw = join(root, 'node_modules', '.bin', 'attw');
const failed = [];

try {
  for (const name of packages) {
    const packed = JSON.parse(
      execFileSync('pnpm', ['pack', '--pack-destination', out, '--json'], {
        cwd: join(root, 'packages', name),
        encoding: 'utf8',
      }),
    );
    const tarball = (Array.isArray(packed) ? packed[0] : packed).filename;
    try {
      execFileSync(attw, [tarball, '--profile', 'esm-only'], { stdio: 'pipe' });
      console.log(`types ok: ${name}`);
    } catch (error) {
      failed.push(name);
      console.error(`types failed: ${name}\n${error.stdout ?? ''}${error.stderr ?? ''}`);
    }
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failed.length > 0) {
  console.error(`Type resolution check failed for: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`Type resolution check passed for ${packages.length} packages.`);
