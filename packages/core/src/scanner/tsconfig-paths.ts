import { readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';

export interface PathMapping {
  /** Pattern with at most one `*`, for example `@/*`. */
  pattern: string;
  /** Absolute target patterns, in the order the config lists them. */
  targets: string[];
}

export interface TsconfigPaths {
  /** Absolute `baseUrl`, when one is configured. */
  baseUrl?: string;
  paths: PathMapping[];
}

const MAX_EXTENDS_DEPTH = 8;

interface LoadedConfig {
  baseUrl?: string;
  paths?: { dir: string; map: Record<string, string[]> };
}

/**
 * Read `paths` and `baseUrl` from `tsconfig.json` (else `jsconfig.json`) in
 * `cwd`, following relative `extends`. Package `extends` are skipped. Any
 * problem yields no mappings; this never throws.
 */
export function loadTsconfigPaths(cwd: string): TsconfigPaths {
  try {
    for (const name of ['tsconfig.json', 'jsconfig.json']) {
      const file = resolve(cwd, name);
      if (readJsonc(file) === undefined) {
        continue;
      }
      const loaded = loadConfig(file, new Set(), 0);
      const baseUrl = loaded.baseUrl;
      const paths: PathMapping[] = [];
      if (loaded.paths) {
        const base = baseUrl ?? loaded.paths.dir;
        for (const [pattern, targets] of Object.entries(loaded.paths.map)) {
          paths.push({ pattern, targets: targets.map((target) => resolve(base, target)) });
        }
      }
      return { ...(baseUrl ? { baseUrl } : {}), paths };
    }
  } catch {
    // Fall through: a broken config must never fail a scan.
  }
  return { paths: [] };
}

function loadConfig(file: string, seen: Set<string>, depth: number): LoadedConfig {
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
    if (typeof parent !== 'string' || !(parent.startsWith('.') || parent.startsWith('/'))) {
      continue;
    }
    const withExt = extname(parent) === '.json' ? parent : `${parent}.json`;
    const inherited = loadConfig(resolve(dirname(file), withExt), seen, depth + 1);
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
