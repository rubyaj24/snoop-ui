import {
  applyChange,
  replayedSave,
  type Scenario,
  type ScenarioChange,
} from './scenarios-model.js';

/** What the last GET or successful write told us about one component's file. */
export interface Confirmed {
  id: string;
  list: Scenario[];
  revision: string;
  unreadable: string | null;
}

export interface Result {
  status: number;
  scenarios: Scenario[];
  revision: string;
  unreadable?: { reason: string; file: string; message?: string };
  error?: string;
}

export type ScenariosRequest = (
  method: 'GET' | 'PUT',
  payload?: { scenarios: Scenario[]; revision: string; moveAside?: boolean },
) => Promise<Result>;

/** The state the sync steps read and update. The hook backs it with refs and state. */
export interface SyncContext {
  /** The component the file belongs to. */
  id: string;
  request: ScenariosRequest;
  confirmed(): Confirmed;
  confirm(next: Confirmed): void;
  /** Whether `id` is still the selected component. Stale results are dropped. */
  isCurrent(): boolean;
  /** Shows a message, or clears it with null. */
  show(message: string | null): void;
}

export const NOT_LOADED_MESSAGE =
  'Saved scenarios have not loaded yet. Wait a moment and try again.';
export const CHANGED_AGAIN_MESSAGE = 'The saved scenarios changed again while saving. Try again.';
export const CHANGED_MESSAGE =
  'The saved scenarios changed since you loaded them. Review them and try again.';

export function fromResult(id: string, result: Result): Confirmed {
  return {
    id,
    list: result.scenarios,
    revision: result.revision,
    unreadable: result.unreadable
      ? (result.unreadable.message ??
        `The saved scenarios file can't be read: ${result.unreadable.reason}. Fix or move .snoop/scenarios/${result.unreadable.file} to save new scenarios.`)
      : null,
  };
}

/** Reloads the file after a 412 and confirms the fresh state. */
async function reload(context: SyncContext): Promise<Confirmed> {
  const fresh = fromResult(context.id, await context.request('GET'));
  if (context.isCurrent()) context.confirm(fresh);
  return fresh;
}

/**
 * Applies one change to the latest confirmed list and saves it. On a 412 it
 * reloads and replays the change by name, once.
 */
export async function runWrite(context: SyncContext, change: ScenarioChange): Promise<void> {
  const { id, show } = context;
  let base = context.confirmed();
  if (base.id !== id) return show(NOT_LOADED_MESSAGE);
  if (base.unreadable) return show(base.unreadable);
  const seen = base.list;
  let note: string | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let next = change;
    if (attempt > 0 && change.kind === 'save') {
      const replay = replayedSave(seen, base.list, change);
      next = replay.change;
      if (replay.renamedFrom && next.kind === 'save') {
        note = `"${replay.renamedFrom}" was changed in another tab, so your scenario was saved as "${next.name}".`;
      }
    }
    const built = applyChange(base.list, next);
    if (!built.ok) return show(built.error);
    const result = await context.request('PUT', {
      scenarios: built.list,
      revision: base.revision,
    });
    if (result.status === 412) {
      base = await reload(context);
      if (base.unreadable) return show(base.unreadable);
      continue;
    }
    if (context.isCurrent()) context.confirm(fromResult(id, result));
    return show(note);
  }
  show(CHANGED_AGAIN_MESSAGE);
}

/** Renames an unreadable file aside. A 412 reloads instead of trusting the error body. */
export async function runMoveAside(context: SyncContext): Promise<void> {
  const base = context.confirmed();
  if (base.id !== context.id || !base.unreadable) return;
  const result = await context.request('PUT', {
    scenarios: [],
    revision: base.revision,
    moveAside: true,
  });
  if (!context.isCurrent()) return;
  if (result.status === 412) {
    await reload(context);
    return context.show(CHANGED_MESSAGE);
  }
  context.confirm(fromResult(context.id, result));
  context.show(null);
}

/** Runs jobs one at a time, in the order they were added. A failing job does not stop the rest. */
export function createSerialQueue(): (job: () => Promise<void>) => Promise<void> {
  let tail: Promise<void> = Promise.resolve();
  return (job) => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
}
