import { existsSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { relativePosix } from '../utils/paths.js';
import { compareStrings } from '../utils/compare.js';
import { loadTsconfigPaths } from './tsconfig-paths.js';

const RESOLVABLE_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs', '.cts', '.cjs'];

export type ImportResolver = (fromFile: string, source: string) => string | undefined;

export interface ImportResolverOptions {
  /** Extra alias map: string prefix (or exact name) to an absolute replacement. */
  aliases?: Record<string, string>;
}

/**
 * Resolve relative, root-relative, `tsconfig`/`jsconfig` `paths`/`baseUrl`, and
 * configured alias imports to files that are part of the scan. Package imports
 * return undefined.
 */
export function createImportResolver(
  cwd: string,
  files: Set<string>,
  options: ImportResolverOptions = {},
): ImportResolver {
  const tsconfig = loadTsconfigPaths(cwd);
  // Longest pattern prefix first so `@/components/*` beats `@/*`.
  const mappings = [...tsconfig.paths].sort(
    (a, b) => b.pattern.length - a.pattern.length || compareStrings(a.pattern, b.pattern),
  );
  const aliases = Object.entries(options.aliases ?? {}).sort(
    ([a], [b]) => b.length - a.length || compareStrings(a, b),
  );

  const tryBase = (base: string): string | undefined => {
    const sourceExtension = extname(base);
    if (sourceExtension && !RESOLVABLE_EXTENSIONS.includes(sourceExtension)) {
      return undefined;
    }

    const candidates: string[] = [];

    if (sourceExtension) {
      candidates.push(base);
      for (const extension of RESOLVABLE_EXTENSIONS) {
        candidates.push(`${base.slice(0, -sourceExtension.length)}${extension}`);
      }
    } else {
      candidates.push(base);
      for (const extension of RESOLVABLE_EXTENSIONS) {
        candidates.push(`${base}${extension}`);
        candidates.push(resolve(base, `index${extension}`));
      }
    }

    for (const candidate of candidates) {
      if (!isFile(candidate)) {
        continue;
      }

      const relative = relativePosix(cwd, candidate);
      if (files.has(relative)) {
        return relative;
      }
    }

    return undefined;
  };

  return (fromFile, rawSource) => {
    // Strip a `?query` or `#hash` suffix, but keep a leading `#` (package imports).
    const suffix = rawSource.slice(1).search(/[?#]/);
    const source = suffix === -1 ? rawSource : rawSource.slice(0, suffix + 1);
    if (!source) {
      return undefined;
    }

    if (source.startsWith('.')) {
      return tryBase(resolve(cwd, dirname(fromFile), source));
    }
    if (source.startsWith('/')) {
      return tryBase(resolve(cwd, source.slice(1)));
    }

    for (const { pattern, targets } of mappings) {
      const captured = matchPattern(pattern, source);
      if (captured === undefined) {
        continue;
      }
      for (const target of targets) {
        const found = tryBase(target.includes('*') ? target.replace('*', () => captured) : target);
        if (found) {
          return found;
        }
      }
    }

    if (tsconfig.baseUrl) {
      const found = tryBase(resolve(tsconfig.baseUrl, source));
      if (found) {
        return found;
      }
    }

    for (const [find, replacement] of aliases) {
      if (source === find || source.startsWith(find.endsWith('/') ? find : `${find}/`)) {
        const found = tryBase(resolve(replacement, source.slice(find.length).replace(/^\//, '')));
        if (found) {
          return found;
        }
      }
    }

    return undefined;
  };
}

/** Return the `*` capture ('' when the pattern has none) or undefined on no match. */
function matchPattern(pattern: string, source: string): string | undefined {
  const star = pattern.indexOf('*');
  if (star === -1) {
    return pattern === source ? '' : undefined;
  }
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  if (
    source.length >= prefix.length + suffix.length &&
    source.startsWith(prefix) &&
    source.endsWith(suffix)
  ) {
    return source.slice(prefix.length, source.length - suffix.length);
  }
  return undefined;
}

function isFile(path: string): boolean {
  if (!existsSync(path)) {
    return false;
  }

  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
