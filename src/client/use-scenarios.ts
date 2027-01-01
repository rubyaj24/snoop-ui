import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { fetchWithTimeout } from './api.js';
import { applicableOverrides, type ControlSpec, type Overrides } from './prop-controls-model.js';
import {
  activeScenario,
  canAddScenario,
  skippedMessage,
  type Scenario,
  type ScenarioChange,
} from './scenarios-model.js';
import {
  createSerialQueue,
  fromResult,
  runMoveAside,
  runWrite,
  type Confirmed,
  type Result,
  type SyncContext,
} from './scenarios-sync.js';

export interface ScenariosApi {
  /** Saved scenarios of the selected component. */
  list: readonly Scenario[];
  /** Name of the scenario equal to the current overrides, if any. */
  active: string | null;
  /** The preview has prop overrides (it is not the component's defaults). */
  modified: boolean;
  /** The current overrides can be saved as a new scenario. */
  canSave: boolean;
  /** A save is in flight or queued; controls that change the list are disabled. */
  saving: boolean;
  error: string | null;
  /** Set when the saved file cannot be read. Saving is off until it is moved aside. */
  unreadable: string | null;
  /** Values of the last applied scenario that did not fit the current props. */
  notice: string | null;
  /** Replaces the overrides with the scenario's. Preview only. */
  apply(name: string): void;
  /** Back to the component's own defaults. */
  applyDefault(): void;
  save(name?: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
  /** Renames the unreadable file aside so new scenarios can be saved. */
  moveAside(): Promise<void>;
}

const EMPTY: Confirmed = { id: '', list: [], revision: '', unreadable: null };

/**
 * Saved scenarios (`.snoop/scenarios/`) of the selected component. They load
 * when the canvas is shown, and every change is written through the local
 * endpoint, one at a time, each built from the latest confirmed list and sent
 * with its revision. Applying one replaces the in-memory prop overrides.
 */
export function useScenarios(
  token: string | undefined,
  componentId: string | null,
  active: boolean,
  overrides: Overrides,
  replaceOverrides: (next: Overrides) => void,
  controls: readonly ControlSpec[] = [],
): ScenariosApi {
  const [state, setState] = useState<Confirmed>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const latest = useRef({ token, componentId });
  latest.current = { token, componentId };
  const confirmed = useRef<Confirmed>(EMPTY);
  const queue = useRef(createSerialQueue());

  const confirm = useCallback((next: Confirmed) => {
    confirmed.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    setError(null);
    setNotice(null);
    if (!active || !token || !componentId) return;
    let stale = false;
    void request(token, componentId, 'GET')
      .then((result) => {
        if (!stale) confirm(fromResult(componentId, result));
      })
      .catch((cause: unknown) => {
        if (!stale) setError(messageOf(cause));
      });
    return () => {
      stale = true;
    };
  }, [active, token, componentId, confirm]);

  const enqueue = useCallback(
    (run: (token: string, id: string) => Promise<void>): Promise<void> => {
      const { token: current, componentId: id } = latest.current;
      if (!current || !id) return Promise.resolve();
      setPending((count) => count + 1);
      return queue.current(async () => {
        try {
          await run(current, id);
        } catch (cause) {
          if (latest.current.componentId === id) setError(messageOf(cause));
        } finally {
          setPending((count) => count - 1);
        }
      });
    },
    [],
  );

  const contextFor = useCallback(
    (tokenNow: string, id: string): SyncContext => ({
      id,
      request: (method, payload) => request(tokenNow, id, method, payload),
      confirmed: () => confirmed.current,
      confirm,
      isCurrent: () => latest.current.componentId === id,
      show: (message) => {
        if (latest.current.componentId === id) setError(message);
      },
    }),
    [confirm],
  );

  const write = useCallback(
    (change: ScenarioChange) =>
      enqueue((tokenNow, id) => runWrite(contextFor(tokenNow, id), change)),
    [enqueue, contextFor],
  );

  const moveAside = useCallback(
    () => enqueue((tokenNow, id) => runMoveAside(contextFor(tokenNow, id))),
    [enqueue, contextFor],
  );

  const list = state.id === componentId ? state.list : NONE;
  const unreadable = state.id === componentId ? state.unreadable : null;
  const saving = pending > 0;
  const hasOverrides = Object.keys(overrides).length > 0;

  return {
    list,
    active: activeScenario(list, overrides),
    modified: hasOverrides,
    canSave: hasOverrides && canAddScenario(list) && !unreadable && !saving,
    saving,
    error,
    unreadable,
    notice,
    apply: (name) => {
      const found = list.find((entry) => entry.name === name);
      if (!found) return;
      const { applied, skipped } = applicableOverrides(controls, found.overrides);
      replaceOverrides(applied);
      setNotice(skipped.length > 0 ? skippedMessage(skipped) : null);
    },
    applyDefault: () => {
      replaceOverrides({});
      setNotice(null);
    },
    save: (name) => write({ kind: 'save', name: name ?? '', overrides }),
    rename: (from, to) => write({ kind: 'rename', from, to }),
    remove: (name) => write({ kind: 'remove', name }),
    moveAside,
  };
}

const API_PREFIX = '/__snoop';
const NONE: Scenario[] = [];

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Could not reach Snoop.';
}

/** 412 is returned to the caller; every other failure throws. */
async function request(
  token: string,
  componentId: string,
  method: 'GET' | 'PUT',
  payload?: { scenarios: Scenario[]; revision: string; moveAside?: boolean },
): Promise<Result> {
  const url = new URL(`${API_PREFIX}/scenarios`, window.location.href);
  url.searchParams.set('component', componentId);
  const response = await fetchWithTimeout(url, {
    method,
    headers: {
      Accept: 'application/json',
      'x-snoop-token': token,
      ...(payload
        ? { 'Content-Type': 'application/json', 'If-Match': `"${payload.revision}"` }
        : {}),
    },
    ...(payload
      ? {
          body: JSON.stringify({
            scenarios: payload.scenarios,
            ...(payload.moveAside ? { moveAside: true } : {}),
          }),
        }
      : {}),
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as Partial<Result>;
  if (!response.ok && response.status !== 412) {
    throw new Error(body.error ?? `Snoop API request failed: ${response.status}`);
  }
  return {
    status: response.status,
    scenarios: body.scenarios ?? [],
    revision: body.revision ?? '',
    ...(body.unreadable ? { unreadable: body.unreadable } : {}),
    ...(body.error ? { error: body.error } : {}),
  };
}
