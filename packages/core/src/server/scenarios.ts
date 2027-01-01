import { createHash, randomBytes } from 'node:crypto';
import { link, lstat, mkdir, open, readFile, rename, rm, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { findScenarioValueProblem } from '../schema/scenario-limits.js';
import { SCENARIO_LIMITS, ScenarioFileSchema, type Scenario } from '../schema/scenarios.js';

const SCENARIOS_DIR = join('.snoop', 'scenarios');

/**
 * A file name for a component id. Anything outside `[A-Za-z0-9._-]` becomes `_`
 * and a short hash of the original id keeps different ids apart, so no id can
 * reach outside the scenarios directory or collide with another.
 */
export function scenarioFileName(componentId: string): string {
  const readable = componentId
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+/, '')
    .slice(0, 80);
  const hash = createHash('sha256').update(componentId).digest('hex').slice(0, 10);
  return `${readable || 'component'}-${hash}.json`;
}

/** JSON with object keys sorted at every level, so equal input gives identical bytes. */
export function stableStringify(value: unknown): string {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function scenarioPath(root: string, componentId: string): string {
  const directory = resolve(root, SCENARIOS_DIR);
  const target = resolve(directory, scenarioFileName(componentId));
  if (!target.startsWith(`${directory}${sep}`)) {
    throw new Error('Scenario path escaped .snoop/scenarios');
  }
  return target;
}

export type ReadScenariosResult =
  | { status: 'missing'; scenarios: []; revision: typeof MISSING_REVISION }
  | { status: 'ok'; scenarios: Scenario[]; revision: string }
  | { status: 'unreadable'; scenarios: []; revision: string; reason: string; file: string };

/** Revision of a file that does not exist. */
export const MISSING_REVISION = 'missing';

function revisionOf(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

/** The message the dashboard shows for a file Snoop cannot read. */
export function unreadableMessage(file: string, reason: string): string {
  return `The saved scenarios file can't be read: ${reason}. Fix or move .snoop/scenarios/${file} to save new scenarios.`;
}

/**
 * Saved scenarios of one component. A missing file is `missing`; a file that
 * exists but cannot be used (broken JSON, newer version, wrong component,
 * unreadable) is `unreadable` with a reason, and is never treated as empty.
 */
export async function readScenarios(
  root: string,
  componentId: string,
): Promise<ReadScenariosResult> {
  const target = scenarioPath(root, componentId);
  const file = basename(target);
  const blocked = await unsafeLocation(root, target);
  if (blocked) return unreadable(file, blocked.reason, blocked.revision);
  let text: string;
  try {
    text = await readFile(target, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { status: 'missing', scenarios: [], revision: MISSING_REVISION };
    }
    const code = (error as NodeJS.ErrnoException).code ?? 'read error';
    return unreadable(file, `it could not be opened (${code})`, code);
  }
  const revision = revisionOf(text);
  const fail = (reason: string): ReadScenariosResult => ({
    status: 'unreadable',
    scenarios: [],
    revision,
    reason,
    file,
  });
  if (Buffer.byteLength(text) > SCENARIO_LIMITS.maxFileBytes) return fail('the file is too large');
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return fail(`it is not valid JSON (${(error as Error).message})`);
  }
  const version = (json as { version?: unknown } | null)?.version;
  if (typeof version === 'number' && version !== 1) {
    return fail(
      version > 1
        ? `it was written by a newer version of Snoop (file version ${version})`
        : `its file version ${version} is not supported`,
    );
  }
  const problem = findScenarioValueProblem(json);
  if (problem) return fail(problem);
  const parsed = ScenarioFileSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` at ${issue.path.join('.')}` : '';
    return fail(`it does not match the scenarios format${where}: ${issue?.message ?? 'bad data'}`);
  }
  if (parsed.data.componentId !== componentId) {
    return fail('it belongs to a different component');
  }
  return { status: 'ok', scenarios: parsed.data.scenarios, revision };
}

/**
 * Why the scenarios location cannot be used, checked with lstat before any
 * read or write: a symlinked `.snoop`, `.snoop/scenarios` or target file could
 * lead outside `.snoop/`, and a directory at the target is not a scenarios file.
 */
async function unsafeLocation(
  root: string,
  target: string,
): Promise<{ reason: string; revision: string } | null> {
  const linked = await symlinkedDirectory(root);
  if (linked) return { reason: linked.replace(/\.$/, ''), revision: 'symlink-dir' };
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) {
      return {
        reason: 'it is a symbolic link and Snoop does not follow links',
        revision: 'symlink',
      };
    }
    if (info.isDirectory()) {
      return { reason: 'a folder with this name is in the way', revision: 'directory' };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return null;
}

function unreadable(file: string, reason: string, revision: string): ReadScenariosResult {
  return { status: 'unreadable', scenarios: [], revision: `error:${revision}`, reason, file };
}

export type WriteScenariosResult =
  | { ok: true; scenarios: Scenario[]; revision: string }
  | {
      ok: false;
      status: 400 | 409 | 412 | 413 | 428;
      error: string;
      unreadable?: { reason: string; file: string; revision: string };
    };

export interface WriteScenariosOptions {
  /** Revision the client last saw (from GET). Required; a mismatch is refused. */
  ifMatch?: string;
  /** Rename an unreadable file to `<file>.invalid-<n>.json` and save anyway. */
  moveAside?: boolean;
}

/** One queue per scenario file: writes to the same file run one after another. */
const queues = new Map<string, Promise<unknown>>();

function serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

/** Writes through a new exclusive temp file in the same directory, then renames it. */
async function atomicWrite(target: string, text: string): Promise<void> {
  const temporary = join(
    dirname(target),
    `.${basename(target)}.${randomBytes(8).toString('hex')}.tmp`,
  );
  const handle = await open(temporary, 'wx', 0o644);
  try {
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Renames a file that cannot be read to `<file>.invalid-<n>.json`; never overwrites one. */
async function moveAsideFile(target: string): Promise<string | null> {
  try {
    if (!(await lstat(target)).isDirectory()) return await linkAside(target);
  } catch (error) {
    // Already gone (another request moved it): nothing left to move aside.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return `${basename(target)} is a folder, not a file. Move or remove it yourself, then save again.`;
}

async function linkAside(target: string): Promise<string | null> {
  for (let n = 1; n < 1000; n += 1) {
    try {
      await link(target, `${target}.invalid-${n}.json`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      throw error;
    }
    await unlink(target);
    return null;
  }
  throw new Error('Too many moved-aside scenario files');
}

function normalizeRevision(value: string): string {
  return value.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
}

/** Validates and writes the scenario list. An empty list removes the file. */
export async function writeScenarios(
  root: string,
  componentId: string,
  scenarios: unknown,
  options: WriteScenariosOptions = {},
): Promise<WriteScenariosResult> {
  const valueProblem = findScenarioValueProblem(scenarios);
  if (valueProblem) {
    return { ok: false, status: 400, error: `Invalid scenarios: ${valueProblem}` };
  }
  const parsed = ScenarioFileSchema.safeParse({ version: 1, componentId, scenarios });
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: `Invalid scenarios: ${parsed.error.issues[0]?.message ?? 'bad input'}`,
    };
  }
  const text = stableStringify(parsed.data);
  if (parsed.data.scenarios.length > 0 && Buffer.byteLength(text) > SCENARIO_LIMITS.maxFileBytes) {
    return { ok: false, status: 413, error: 'Scenarios are too large to save for this component.' };
  }
  if (options.ifMatch === undefined) {
    return {
      ok: false,
      status: 428,
      error: 'Send the revision you last loaded in an If-Match header.',
    };
  }
  const expected = normalizeRevision(options.ifMatch);
  const target = scenarioPath(root, componentId);

  return serialize(target, async () => {
    const linked = await symlinkedDirectory(root);
    if (linked) return { ok: false as const, status: 409 as const, error: linked };
    const current = await readScenarios(root, componentId);
    if (current.revision !== expected) {
      return {
        ok: false as const,
        status: 412 as const,
        error: 'The saved scenarios changed since you loaded them. Reload and try again.',
      };
    }
    if (current.status === 'unreadable') {
      if (!options.moveAside) {
        return {
          ok: false as const,
          status: 409 as const,
          error: unreadableMessage(current.file, current.reason),
          unreadable: { reason: current.reason, file: current.file, revision: current.revision },
        };
      }
      const blocked = await moveAsideFile(target);
      if (blocked) return { ok: false as const, status: 409 as const, error: blocked };
    }
    if (parsed.data.scenarios.length === 0) {
      await rm(target, { force: true });
      return { ok: true as const, scenarios: [], revision: MISSING_REVISION };
    }
    await mkdir(resolve(root, SCENARIOS_DIR), { recursive: true });
    await atomicWrite(target, text);
    return { ok: true as const, scenarios: parsed.data.scenarios, revision: revisionOf(text) };
  });
}

/** A refusal message when `.snoop/scenarios` is a symlink (writes could leave `.snoop/`). */
async function symlinkedDirectory(root: string): Promise<string | null> {
  for (const path of [resolve(root, '.snoop'), resolve(root, SCENARIOS_DIR)]) {
    try {
      if ((await lstat(path)).isSymbolicLink()) {
        return `${relativeLabel(root, path)} is a symbolic link. Snoop only writes inside .snoop/, so replace it with a real directory.`;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}

function relativeLabel(root: string, path: string): string {
  return path
    .slice(resolve(root).length + 1)
    .split(sep)
    .join('/');
}

export type DeleteScenariosResult =
  | { ok: true; removed: boolean }
  | {
      ok: false;
      status: 409 | 412 | 428;
      error: string;
      unreadable?: { reason: string; file: string; revision: string };
    };

/**
 * Removes the saved file. Like a save it needs the revision the caller last
 * saw, and a file that cannot be read is kept (409) unless `moveAside` is set,
 * in which case it is renamed to `<file>.invalid-<n>.json` instead of deleted.
 */
export async function deleteScenarios(
  root: string,
  componentId: string,
  options: WriteScenariosOptions = {},
): Promise<DeleteScenariosResult> {
  if (options.ifMatch === undefined) {
    return {
      ok: false,
      status: 428,
      error: 'Send the revision you last loaded in an If-Match header.',
    };
  }
  const expected = normalizeRevision(options.ifMatch);
  const target = scenarioPath(root, componentId);
  return serialize(target, async (): Promise<DeleteScenariosResult> => {
    const linked = await symlinkedDirectory(root);
    if (linked) return { ok: false, status: 409, error: linked };
    const current = await readScenarios(root, componentId);
    if (current.revision !== expected) {
      return {
        ok: false,
        status: 412,
        error: 'The saved scenarios changed since you loaded them. Reload and try again.',
      };
    }
    if (current.status === 'missing') return { ok: true, removed: false };
    if (current.status === 'unreadable') {
      if (!options.moveAside) {
        return {
          ok: false,
          status: 409,
          error: unreadableMessage(current.file, current.reason),
          unreadable: { reason: current.reason, file: current.file, revision: current.revision },
        };
      }
      const blocked = await moveAsideFile(target);
      if (blocked) return { ok: false, status: 409, error: blocked };
      return { ok: true, removed: true };
    }
    await unlink(target);
    return { ok: true, removed: true };
  });
}
