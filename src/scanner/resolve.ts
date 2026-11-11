import { existsSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { relativePosix } from '../utils/paths.js';

const RESOLVABLE_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mts', '.mjs', '.cts', '.cjs'];

export type ImportResolver = (fromFile: string, source: string) => string | undefined;

/**
 * Resolve relative imports to files that are part of the scan. Aliases and
 * package imports intentionally return undefined in M1; the dashboard can add
 * alias support without changing the manifest shape.
 */
export function createImportResolver(cwd: string, files: Set<string>): ImportResolver {
  return (fromFile, rawSource) => {
    const source = rawSource.split(/[?#]/)[0] ?? rawSource;
    if (!source) {
      return undefined;
    }

    let base: string;
    if (source.startsWith('.')) {
      base = resolve(cwd, dirname(fromFile), source);
    } else if (source.startsWith('/')) {
      base = resolve(cwd, source.slice(1));
    } else {
      return undefined;
    }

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
