import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { fetchWithTimeout } from './api.js';
import type { Overrides } from './prop-controls-model.js';
import {
  activeScenario,
  canAddScenario,
  cleanName,
  defaultName,
  renamedScenario,
  withScenario,
  withoutScenario,
  type Scenario,
} from './scenarios-model.js';

export interface ScenariosApi {
  /** Saved scenarios of the selected component. */
  list: readonly Scenario[];
  /** Name of the scenario equal to the current overrides, if any. */
  active: string | null;
  /** The preview has prop overrides (it is not the component's defaults). */
  modified: boolean;
  /** The current overrides can be saved as a new scenario. */
  canSave: boolean;
  error: string | null;
  /** Replaces the overrides with the scenario's. Preview only. */
  apply(name: string): void;
  /** Back to the component's own defaults. */
  applyDefault(): void;
  save(name?: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
}

/**
 * Saved scenarios (`.snoop/scenarios/`) of the selected component. They load
 * when the canvas is shown, and every change is written through the local
 * endpoint. Applying one replaces the in-memory prop overrides.
 */
export function useScenarios(
  token: string | undefined,
  componentId: string | null,
  active: boolean,
  overrides: Overrides,
  replaceOverrides: (next: Overrides) => void,
): ScenariosApi {
  const [state, setState] = useState<{ id: string; list: Scenario[] }>({ id: '', list: [] });
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ token, componentId });
  latest.current = { token, componentId };

  useEffect(() => {
    setError(null);
    if (!active || !token || !componentId) return;
    let stale = false;
    void request(token, componentId, 'GET')
      .then((list) => {
        if (!stale) setState({ id: componentId, list });
      })
      .catch((cause: unknown) => {
        if (!stale) setError(messageOf(cause));
      });
    return () => {
      stale = true;
    };
  }, [active, token, componentId]);

  const list = state.id === componentId ? state.list : NONE;

  const write = useCallback(async (next: Scenario[] | null) => {
    const { token: current, componentId: id } = latest.current;
    if (!current || !id || !next) return;
    try {
      const saved = await request(current, id, 'PUT', next);
      setState({ id, list: saved });
      setError(null);
    } catch (cause) {
      setError(messageOf(cause));
    }
  }, []);

  return {
    list,
    active: activeScenario(list, overrides),
    modified: Object.keys(overrides).length > 0,
    canSave: Object.keys(overrides).length > 0 && canAddScenario(list),
    error,
    apply: (name) => {
      const found = list.find((entry) => entry.name === name);
      if (found) replaceOverrides(found.overrides);
    },
    applyDefault: () => replaceOverrides({}),
    save: (name) =>
      write(withScenario(list, cleanName(name ?? '') || defaultName(list), overrides)),
    rename: (from, to) => write(renamedScenario(list, from, to)),
    remove: (name) => write(withoutScenario(list, name)),
  };
}

const API_PREFIX = '/__snoop';
const NONE: Scenario[] = [];

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Could not reach Snoop.';
}

async function request(
  token: string,
  componentId: string,
  method: 'GET' | 'PUT',
  scenarios?: Scenario[],
): Promise<Scenario[]> {
  const url = new URL(`${API_PREFIX}/scenarios`, window.location.href);
  url.searchParams.set('component', componentId);
  const response = await fetchWithTimeout(url, {
    method,
    headers: {
      Accept: 'application/json',
      'x-snoop-token': token,
      ...(scenarios ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(scenarios ? { body: JSON.stringify({ scenarios }) } : {}),
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as {
    scenarios?: Scenario[];
    error?: string;
  };
  if (!response.ok) throw new Error(body.error ?? `Snoop API request failed: ${response.status}`);
  return body.scenarios ?? [];
}
