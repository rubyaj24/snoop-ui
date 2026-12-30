import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, resolve } from 'node:path';

export interface PathMapping {
  /** Pattern with at most one `*`, for example `@/*`. */
  pattern: string;
  /** Absolute target patterns, in the order the config lists them. */
  targets: string[];
}

export interface UnresolvedExtends {
  /** Absolute path of the config that has the `extends`. */
  file: string;
  /** The `extends` value as written. */
  extends: string;
}

export interface TsconfigPaths {
  /** Absolute `baseUrl`, when one is configured. */
  baseUrl?: string;
  paths: PathMapping[];
  /**
   * `extends` entries that point at no file. Their `paths` and `baseUrl` are
   * missing from the result, so aliases they define do not resolve.
   */
  unresolved: UnresolvedExtends[];
}

const MAX_EXTENDS_DEPTH = 8;

interface LoadedConfig {
  baseUrl?: string;
  paths?: { dir: string; map: Record<string, string[]> };
}

/**
 * Read `paths` and `baseUrl` from `tsconfig.json` (else `jsconfig.json`) in
 * `cwd`, following relative and package `extends` (array form, cycles guarded). Any
 * problem yields no mappings; this never throws.
 */
export function loadTsconfigPaths(cwd: string): TsconfigPaths {
  try {
    for (const name of ['tsconfig.json', 'jsconfig.json']) {
      const file = resolve(cwd, name);
      if (readJsonc(file) === undefined) {
        continue;
      }
      const unresolved: UnresolvedExtends[] = [];
      const loaded = loadConfig(file, new Set(), 0, unresolved);
      const baseUrl = loaded.baseUrl;
      const paths: PathMapping[] = [];
      if (loaded.paths) {
        const base = baseUrl ?? loaded.paths.dir;
        for (const [pattern, targets] of Object.entries(loaded.paths.map)) {
          paths.push({ pattern, targets: targets.map((target) => resolve(base, target)) });
        }
      }
      return { ...(baseUrl ? { baseUrl } : {}), paths, unresolved };
    }
  } catch {
    // Fall through: a broken config must never fail a scan.
  }
  return { paths: [], unresolved: [] };
}

function loadConfig(
  file: string,
  seen: Set<string>,
  depth: number,
  unresolved: UnresolvedExtends[],
): LoadedConfig {
  if (seen.has(file) || depth > MAX_EXTENDS_DEPTH) {
    return {};
  }
  seen.add(file);

  const json = readJsonc(file);
  if (!isRecord(json)) {
    return {};
  }

  const result: LoadedConfig = {};
  const parents = Array.isArray(json['extends']) ? json['extends'] : [json['extends']];
  for (const parent of parents) {
    if (typeof parent !== 'string' || parent === '') {
      continue;
    }
    const parentFile = resolveExtends(dirname(file), parent);
    if (!parentFile || !isFile(parentFile)) {
      unresolved.push({ file, extends: parent });
      continue;
    }
    const inherited = loadConfig(parentFile, seen, depth + 1, unresolved);
    if (inherited.baseUrl !== undefined) {
      result.baseUrl = inherited.baseUrl;
    }
    if (inherited.paths) {
      result.paths = inherited.paths;
    }
  }

  const options = json['compilerOptions'];
  if (isRecord(options)) {
    if (typeof options['baseUrl'] === 'string') {
      result.baseUrl = resolve(dirname(file), options['baseUrl']);
    }
    const paths = options['paths'];
    if (isRecord(paths)) {
      const map: Record<string, string[]> = {};
      for (const [pattern, targets] of Object.entries(paths)) {
        if (Array.isArray(targets)) {
          map[pattern] = targets.filter((target): target is string => typeof target === 'string');
        }
      }
      result.paths = { dir: dirname(file), map };
    }
  }

  return result;
}

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

/** Resolve one `extends` entry: relative/absolute path, or a package in node_modules. */
function resolveExtends(fromDir: string, parent: string): string | undefined {
  if (parent.startsWith('.') || isAbsolute(parent)) {
    const withExt = extname(parent) === '.json' ? parent : `${parent}.json`;
    return resolve(fromDir, withExt);
  }
  let dir = fromDir;
  for (let i = 0; i < 64; i += 1) {
    const base = resolve(dir, 'node_modules', parent);
    const candidates = extname(parent) === '.json' ? [base] : [`${base}.json`];
    if (extname(parent) !== '.json') {
      const pkg = readJsonc(resolve(base, 'package.json'));
      if (isRecord(pkg) && typeof pkg['tsconfig'] === 'string') {
        candidates.unshift(resolve(base, pkg['tsconfig']));
      }
      candidates.push(resolve(base, 'tsconfig.json'));
    }
    for (const candidate of candidates) {
      if (isFile(candidate)) {
        return candidate;
      }
    }
    const up = dirname(dir);
    if (up === dir) {
      break;
    }
    dir = up;
  }
  return undefined;
}

function readJsonc(file: string): unknown {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
  try {
    return JSON.parse(stripJsonc(text));
  } catch {
    return {};
  }
}

/** Remove comments and trailing commas while leaving string contents alone. */
export function stripJsonc(text: string): string {
  let out = '';
  let i = 0;
  const length = text.length;
  while (i < length) {
    const char = text[i] as string;
    const next = text[i + 1];
    if (char === '"') {
      let j = i + 1;
      while (j < length && text[j] !== '"') {
        j += text[j] === '\\' ? 2 : 1;
      }
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (char === '/' && next === '/') {
      while (i < length && text[i] !== '\n') {
        i += 1;
      }
    } else if (char === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? length : end + 2;
    } else {
      out += char;
      i += 1;
    }
  }
  return out.replace(/,(\s*[}\]])/g, '$1').replace(/^\uFEFF/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
