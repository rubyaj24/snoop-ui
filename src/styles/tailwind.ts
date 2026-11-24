import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { createJiti } from 'jiti';
import { sanitizeMessage } from '../utils/paths.js';
import type { StyleError } from '../schema/styles.js';

const CONFIG_FILES = [
  'tailwind.config.js',
  'tailwind.config.cjs',
  'tailwind.config.mjs',
  'tailwind.config.ts',
  'tailwind.config.cts',
  'tailwind.config.mts',
] as const;

/**
 * Tailwind theme categories that map cleanly to CSS variables. Anything not
 * listed here is skipped: inventing token names for every Tailwind default
 * would drown the real project values.
 */
const CATEGORY_PREFIXES: Record<string, string> = {
  colors: '--color',
  spacing: '--spacing',
  borderRadius: '--radius',
  fontSize: '--text',
  fontFamily: '--font',
  fontWeight: '--font-weight',
  boxShadow: '--shadow',
  screens: '--breakpoint',
  transitionDuration: '--duration',
  transitionTimingFunction: '--ease',
  letterSpacing: '--tracking',
  lineHeight: '--leading',
  maxWidth: '--container',
};

export interface TailwindThemeResult {
  tokens: Record<string, string>;
  found: boolean;
  errors: StyleError[];
}

/**
 * Read Tailwind v3 theme values through Tailwind's own `resolveConfig` and keep
 * only values the project changed from the default theme. Tailwind v4 values
 * arrive as CSS custom properties from `@theme` and are collected by the CSS
 * parser instead.
 */
export async function extractTailwindTheme(cwd: string): Promise<TailwindThemeResult> {
  const configFile = CONFIG_FILES.map((name) => resolve(cwd, name)).find((path) =>
    existsSync(path),
  );

  if (!configFile) {
    return { tokens: {}, found: false, errors: [] };
  }

  const jiti = createJiti(import.meta.url, { interopDefault: true });
  let userConfig: unknown;

  try {
    const loaded = (await jiti.import(configFile)) as unknown;
    userConfig = isRecord(loaded) && 'default' in loaded ? loaded.default : loaded;
  } catch (error) {
    return {
      tokens: {},
      found: true,
      errors: [
        {
          code: 'style/tailwind',
          file: toRelative(cwd, configFile),
          message: sanitizeMessage(
            error instanceof Error ? error.message : 'Could not resolve the Tailwind theme',
            cwd,
          ),
        },
      ],
    };
  }

  // Try to load Tailwind v3 modules (resolveConfig, defaultConfig)
  let resolveConfig: ((config: unknown) => { theme: Record<string, unknown> }) | undefined;
  let defaultConfig: unknown;

  try {
    const require = createRequire(resolve(cwd, 'package.json'));
    resolveConfig = loadTailwindModule<
      (config: unknown) => {
        theme: Record<string, unknown>;
      }
    >(require, 'tailwindcss/resolveConfig');
    defaultConfig = loadTailwindModule<unknown>(require, 'tailwindcss/defaultConfig');
  } catch {
    // Tailwind v4 doesn't export resolveConfig/defaultConfig
    // Theme values come from CSS @theme variables (handled by CSS parser)
  }

  if (resolveConfig && defaultConfig) {
    try {
      const resolved = resolveConfig(userConfig);
      const defaults = resolveConfig(defaultConfig);
      const tokens: Record<string, string> = {};

      for (const [category, prefix] of Object.entries(CATEGORY_PREFIXES)) {
        const projectValues = flattenCategory(resolved.theme[category]);
        const defaultValues = flattenCategory(defaults.theme[category]);

        for (const [path, value] of projectValues) {
          if (defaultValues.get(path) === value) {
            continue;
          }

          tokens[tokenKey(prefix, path)] = value;
        }
      }

      return { tokens, found: true, errors: [] };
    } catch {
      // Fall through to fallback
    }
  }

  // Tailwind v4 or fallback: extract from extended theme config
  const fallbackTokens = extractExtendedThemeTokens(userConfig);
  if (Object.keys(fallbackTokens).length > 0) {
    return { tokens: fallbackTokens, found: true, errors: [] };
  }

  return {
    tokens: {},
    found: true,
    errors: [
      {
        code: 'style/tailwind',
        file: toRelative(cwd, configFile),
        message: sanitizeMessage('Could not resolve the Tailwind theme', cwd),
      },
    ],
  };
}

function extractExtendedThemeTokens(config: unknown): Record<string, string> {
  if (!isRecord(config) || !isRecord(config.theme) || !isRecord(config.theme.extend)) {
    return {};
  }

  const tokens: Record<string, string> = {};

  for (const [category, prefix] of Object.entries(CATEGORY_PREFIXES)) {
    const extended = flattenCategory(config.theme.extend[category]);

    for (const [path, value] of extended) {
      tokens[tokenKey(prefix, path)] = value;
    }
  }

  return tokens;
}

function flattenCategory(value: unknown): Map<string, string> {
  const result = new Map<string, string>();
  flatten(value, [], result);
  return result;
}

function flatten(value: unknown, path: string[], result: Map<string, string>): void {
  if (value === null || value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    const strings = value.filter((entry): entry is string => typeof entry === 'string');
    if (strings.length > 0) {
      result.set(path.join('.'), strings.join(', '));
    }
    return;
  }

  if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      // Tailwind uses `DEFAULT` for the value of a category entry. Keep the
      // parent path so the token name does not end in a dangling `--color-`.
      if (key === 'DEFAULT' && !Array.isArray(child) && typeof child !== 'object') {
        flatten(child, path, result);
      } else {
        flatten(child, [...path, key], result);
      }
    }
    return;
  }

  if (typeof value === 'string' || typeof value === 'number') {
    result.set(path.join('.'), String(value));
  }
}

function tokenKey(prefix: string, path: string): string {
  const name = tokenName(path);
  return name ? `${prefix}-${name}` : prefix;
}

function tokenName(path: string): string {
  return path
    .split('.')
    .filter((part) => part !== 'DEFAULT')
    .map((part) =>
      part
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/[^a-zA-Z0-9-]+/g, '-')
        .toLowerCase(),
    )
    .filter((part) => part.length > 0)
    .join('-');
}

function loadTailwindModule<T>(require: NodeRequire, subpath: string): T {
  try {
    return require(subpath) as T;
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'
    ) {
      return require(`${subpath}.js`) as T;
    }

    throw error;
  }
}

function toRelative(cwd: string, file: string): string {
  return file
    .slice(cwd.length + 1)
    .split('\\')
    .join('/');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
