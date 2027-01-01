// Decides whether a publish may run and under which npm dist-tag.
//
//   master: every public package is a stable semver, dist-tag `latest`.
//   next:   every public package is `X.Y.Z-alpha.N`, dist-tag `alpha`, and
//           .changeset/pre.json is in pre mode with tag `alpha`.
//   other:  refused.
//
// Usage: node scripts/publish-guard.mjs <branch>
// Prints the dist-tag on success (and writes `tag=` to $GITHUB_OUTPUT when set).
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STABLE = /^\d+\.\d+\.\d+$/;
const ALPHA = /^\d+\.\d+\.\d+-alpha\.\d+$/;

/**
 * @param {{ branch: string, packages: Array<{ name: string, version: string, private?: boolean }>, pre: { mode?: string, tag?: string } | null }} input
 * @returns {{ ok: true, tag: string } | { ok: false, errors: string[] }}
 */
export function checkPublishGuard({ branch, packages, pre }) {
  const pub = packages.filter((pkg) => pkg.private !== true);
  if (pub.length === 0) return { ok: false, errors: ['No public packages were found.'] };
  const errors = [];
  let tag;
  let pattern;
  let shape;
  if (branch === 'master') {
    tag = 'latest';
    pattern = STABLE;
    shape = 'a stable version like 1.2.3';
  } else if (branch === 'next') {
    tag = 'alpha';
    pattern = ALPHA;
    shape = 'an alpha version like 0.7.0-alpha.1';
    if (!pre) {
      errors.push('.changeset/pre.json is missing. Run `pnpm changeset pre enter alpha` on next.');
    } else if (pre.mode !== 'pre' || pre.tag !== 'alpha') {
      errors.push(
        `.changeset/pre.json must have "mode": "pre" and "tag": "alpha" (found mode ${JSON.stringify(pre.mode)}, tag ${JSON.stringify(pre.tag)}).`,
      );
    }
  } else {
    return {
      ok: false,
      errors: [`Publishing is only allowed from master or next, not "${branch}".`],
    };
  }
  for (const pkg of pub) {
    if (!pattern.test(pkg.version)) {
      errors.push(`${pkg.name} is ${pkg.version}; ${branch} needs ${shape}.`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, tag };
}

/** Reads package.json files under packages/* and the changesets pre file. */
export function readRepo(root) {
  const packages = [];
  const dir = join(root, 'packages');
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name, 'package.json');
    if (entry.isDirectory() && existsSync(file)) {
      const json = JSON.parse(readFileSync(file, 'utf8'));
      packages.push({ name: json.name, version: json.version, private: json.private === true });
    }
  }
  const preFile = join(root, '.changeset', 'pre.json');
  const pre = existsSync(preFile) ? JSON.parse(readFileSync(preFile, 'utf8')) : null;
  return { packages, pre };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const branch = (process.argv[2] ?? '').replace(/^refs\/heads\//, '');
  const root = resolve(import.meta.dirname, '..');
  const result = checkPublishGuard({ branch, ...readRepo(root) });
  if (!result.ok) {
    for (const error of result.errors) console.error(`::error::${error}`);
    process.exit(1);
  }
  console.log(`Publish guard passed for ${branch}: dist-tag ${result.tag}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${result.tag}\n`);
}
