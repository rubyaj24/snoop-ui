import { readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { glob } from 'tinyglobby';
import { ConfigSchema } from '../schema/config.js';
import {
  StyleIndexSchema,
  sortStyleIndex,
  type StyleIndex,
  type InlineStyle,
} from '../schema/styles.js';
import { STYLE_INDEX_VERSION } from '../schema/version.js';
import { mapLimit } from '../utils/async.js';
import { ALWAYS_IGNORED } from '../utils/globs.js';
import { sanitizeMessage, toPosixPath } from '../utils/paths.js';
import { parseStyleSheet } from './css.js';
import { extractTailwindTheme } from './tailwind.js';

const READ_CONCURRENCY = 8;

export interface ScanStylesOptions {
  cwd?: string;
  /** Extra token files from `snoop.config.ts`; read even outside `src`. */
  tokenFiles?: readonly string[];
  exclude?: readonly string[];
  /** Inline `style` props found by the component scanner. */
  inlineStyles?: readonly InlineStyle[];
  /**
   * Resolve Vite's CSS Modules class names for module files. The plugin
   * supplies this; the CLI leaves it out and keeps original selectors.
   */
  resolveCssModules?: (files: string[]) => Promise<Record<string, Record<string, string>>>;
}

/** Scan CSS and build the static half of style provenance. */
export async function scanStyles(options: ScanStylesOptions = {}): Promise<StyleIndex> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const defaults = ConfigSchema.parse({});
  const exclude = options.exclude ?? defaults.exclude;

  const discovered = await glob('**/*.css', {
    cwd,
    ignore: [...exclude, ...ALWAYS_IGNORED],
    absolute: false,
    onlyFiles: true,
    dot: false,
  });

  const files = new Set([...discovered.map(toPosixPath), ...tokenFiles(cwd, options.tokenFiles)]);
  const sortedFiles = [...files].sort(compare);
  const moduleFiles = sortedFiles.filter((file) => file.endsWith('.module.css'));
  const errors: StyleIndex['errors'] = [];

  let classMaps: Record<string, Record<string, string>> = {};

  if (moduleFiles.length > 0 && options.resolveCssModules) {
    try {
      classMaps = await options.resolveCssModules(moduleFiles);
    } catch (error) {
      errors.push({
        code: 'style/modules',
        file: moduleFiles[0] ?? 'src',
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Could not resolve CSS Modules',
          cwd,
        ),
      });
    }
  }

  const parsed = await mapLimit(sortedFiles, READ_CONCURRENCY, async (file) => {
    const absolutePath = resolve(cwd, file);

    try {
      const source = await readFile(absolutePath, 'utf8');
      return {
        file,
        result: parseStyleSheet(file, source, {
          ...(classMaps[file] ? { classMap: classMaps[file] } : {}),
        }),
      };
    } catch (error) {
      errors.push({
        code: 'style/parse',
        file,
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Could not parse CSS',
          cwd,
        ),
      });
      return undefined;
    }
  });

  const tailwind = await extractTailwindTheme(cwd);
  errors.push(...tailwind.errors);

  const tokens: Record<string, string> = { ...tailwind.tokens };
  const rules: StyleIndex['rules'] = [];
  let usesTailwind = tailwind.found;

  for (const entry of parsed) {
    if (!entry) {
      continue;
    }

    rules.push(...entry.result.rules);
    Object.assign(tokens, entry.result.tokens);
    usesTailwind = usesTailwind || entry.result.tailwind || entry.result.theme;
  }

  return StyleIndexSchema.parse(
    sortStyleIndex({
      version: STYLE_INDEX_VERSION,
      tokens,
      rules,
      inlineStyles: [...(options.inlineStyles ?? [])],
      tailwind: usesTailwind,
      errors,
    }),
  );
}

function tokenFiles(cwd: string, entries: readonly string[] | undefined): string[] {
  if (!entries) {
    return [];
  }

  return entries
    .map((entry) => toPosixPath(relative(cwd, resolve(cwd, entry))))
    .filter((entry) => entry.length > 0);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
