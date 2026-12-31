import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  BaselineSchema,
  DEFAULT_BASELINE_PATH,
  createBaseline,
  type Baseline,
  type DiagnosticsFile,
} from '../schema/diagnostics.js';

/**
 * Resolve a configured baseline path. It must be a `.json` file inside the
 * project's `.snoop/` directory, because Snoop only writes under `.snoop/`
 * (AGENTS.md principle 7). Any other path returns undefined, so a config value
 * can never point a write at source code or outside the project.
 */
export function resolveBaselinePath(
  cwd: string,
  configured: string = DEFAULT_BASELINE_PATH,
): string | undefined {
  const snoopDir = resolve(cwd, '.snoop');
  const absolute = resolve(cwd, configured);
  const inside = relative(snoopDir, absolute);
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return undefined;
  return absolute.endsWith('.json') ? absolute : undefined;
}

export interface LoadedBaseline {
  baseline: Baseline;
  /** Why the configured file was not used, when it exists but cannot be applied. */
  problem?: string;
}

const EMPTY: Baseline = { version: 1, fingerprints: [] };

/**
 * Read the baseline. A missing file is an empty baseline. An unreadable,
 * invalid or disallowed file is also treated as empty, and `problem` says why,
 * so a broken baseline shows every finding instead of failing the scan.
 */
export async function loadBaseline(
  cwd: string,
  configured: string = DEFAULT_BASELINE_PATH,
): Promise<LoadedBaseline> {
  const path = resolveBaselinePath(cwd, configured);
  if (!path) {
    return {
      baseline: EMPTY,
      problem: `baseline "${configured}" is not a .json file under .snoop/, so it is ignored.`,
    };
  }

  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return { baseline: EMPTY };
  }

  try {
    return { baseline: BaselineSchema.parse(JSON.parse(text)) };
  } catch {
    return {
      baseline: EMPTY,
      problem: `${configured} is not a valid baseline file, so no findings are hidden. Run snoop scan --update-baseline to rewrite it.`,
    };
  }
}

/**
 * Write the current diagnostics as the baseline (`snoop scan
 * --update-baseline`). The output is deterministic: unique, sorted
 * fingerprints and no timestamp. Refuses paths outside `.snoop/`.
 */
export async function writeBaseline(
  cwd: string,
  diagnostics: DiagnosticsFile,
  configured: string = DEFAULT_BASELINE_PATH,
): Promise<string> {
  const path = resolveBaselinePath(cwd, configured);
  if (!path) {
    throw new Error(
      `Refusing to write the baseline to "${configured}": it must be a .json file under .snoop/, for example ${DEFAULT_BASELINE_PATH}.`,
    );
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(createBaseline(diagnostics), null, 2)}\n`, 'utf8');
  return path;
}
