import type { Prop } from '@snoopui/core/schema/manifest.js';
import { controlFor, splitUnion } from './prop-controls-model.js';

/**
 * Reproducible states: props whose values put a component into a state such as
 * loading, disabled, error, empty or selected. Detection is deterministic and
 * reads only the scanned props table. EXTRACTED means the prop type says the
 * value is valid (boolean, string, literal union); INFERRED means the prop name
 * or an array type suggests the state. Nothing here touches source.
 */

export type StateSource = 'EXTRACTED' | 'INFERRED';

export interface DetectedState {
  /** Stable id, e.g. `loading` or `status:error`. */
  id: string;
  label: string;
  source: StateSource;
  /** Why the state was detected, in plain language. */
  reason: string;
  /** Prop overrides that reproduce the state. */
  props: Readonly<Record<string, unknown>>;
}

export interface UnreproducibleState {
  id: string;
  label: string;
  reason: string;
}

export interface StateDetection {
  states: DetectedState[];
  unreproducible: UnreproducibleState[];
}

/** The compare grid shows at most this many states. */
export const MAX_COMPARE_STATES = 4;

export const ERROR_MESSAGE = 'Something went wrong';

type Family = 'loading' | 'disabled' | 'error' | 'empty' | 'selected';

const FAMILIES: Record<Family, { names: readonly string[]; label: string }> = {
  loading: {
    names: ['loading', 'isloading', 'pending', 'ispending', 'busy', 'isbusy'],
    label: 'Loading',
  },
  disabled: { names: ['disabled', 'isdisabled'], label: 'Disabled' },
  error: { names: ['error', 'haserror', 'iserror', 'errormessage'], label: 'Error' },
  empty: { names: ['empty', 'isempty'], label: 'Empty' },
  selected: {
    names: [
      'selected',
      'isselected',
      'active',
      'isactive',
      'checked',
      'ischecked',
      'open',
      'isopen',
      'expanded',
      'isexpanded',
    ],
    label: 'Selected',
  },
};

/** Labels for the members of the selected family, so `open` is not shown as `Selected`. */
const SELECTED_LABELS: Record<string, string> = {
  selected: 'Selected',
  active: 'Active',
  checked: 'Checked',
  open: 'Open',
  expanded: 'Expanded',
};

/** Drop a leading `is` from a boolean-style name: `isOpen` -> `open`. */
function baseName(name: string): string {
  const lower = name.toLowerCase();
  return /^is[a-z]/.test(lower) && name.length > 2 && /[A-Z]/.test(name.charAt(2))
    ? lower.slice(2)
    : lower;
}

/** Data-fetching hooks whose loading and error states cannot be set by a prop. */
const DATA_HOOK = /^use(?:Suspense|Infinite)?(?:Query|SWR|Fetch|Mutation|Async)/;

const UNION_NAMES = new Set(['status', 'state']);

function familyOf(name: string): Family | undefined {
  const lower = name.toLowerCase();
  return (Object.keys(FAMILIES) as Family[]).find((key) => FAMILIES[key].names.includes(lower));
}

function words(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function untyped(type: string): boolean {
  return type === '' || type === 'any' || type === 'unknown';
}

function typeText(prop: Prop): string {
  return (prop.type ?? '').trim();
}

function stringMember(type: string): boolean {
  return splitUnion(type).some((member) => member === 'string');
}

/** Detect the states that prop overrides can reproduce, and list the ones they cannot. */
export function detectStates(
  props: readonly Prop[] | undefined,
  needs?: readonly { symbol: string }[],
): StateDetection {
  const states: DetectedState[] = [];
  const unreproducible: UnreproducibleState[] = [];
  const seen = new Set<string>();

  const add = (state: DetectedState) => {
    if (seen.has(state.id)) return;
    seen.add(state.id);
    states.push(state);
  };

  for (const prop of props ?? []) {
    const type = typeText(prop);
    const spec = controlFor(prop);
    const family = familyOf(prop.name);

    if (/^(?:React\.)?Promise\b|\bPromise</.test(type)) {
      unreproducible.push({
        id: `async:${prop.name}`,
        label: words(prop.name),
        reason: 'Needs async data from a promise, which cannot be sent as JSON.',
      });
      continue;
    }

    if (family) {
      const member = family === 'selected' ? baseName(prop.name) : family;
      const label =
        family === 'selected' ? (SELECTED_LABELS[member] ?? 'Selected') : FAMILIES[family].label;
      const stateId = family === 'selected' ? member : family;
      const flagLike = family !== 'error' && untyped(type);
      if (spec.kind === 'boolean' || flagLike) {
        const typed = !untyped(type);
        add({
          id: stateId,
          label,
          source: typed ? 'EXTRACTED' : 'INFERRED',
          reason: typed
            ? `\`${prop.name}\` is typed boolean.`
            : `\`${prop.name}\` has no usable type; the name suggests a boolean flag.`,
          props: { [prop.name]: true },
        });
      } else if (family === 'error' && spec.kind === 'string') {
        add({
          id: stateId,
          label,
          source: 'EXTRACTED',
          reason: `\`${prop.name}\` is typed ${type || 'string'}.`,
          props: { [prop.name]: ERROR_MESSAGE },
        });
      } else if (family === 'error' && stringMember(type)) {
        add({
          id: stateId,
          label,
          source: 'EXTRACTED',
          reason: `\`${prop.name}\` accepts a string.`,
          props: { [prop.name]: ERROR_MESSAGE },
        });
      } else if (spec.kind === 'json' || spec.kind === 'readonly' || spec.kind === 'node') {
        unreproducible.push({
          id: `${family}:${prop.name}`,
          label,
          reason:
            spec.kind === 'json' && /\bError\b/.test(type)
              ? 'Needs an Error object, which cannot be sent as JSON.'
              : type === ''
                ? `\`${prop.name}\` has no type, so Snoop cannot set it to a state value.`
                : `\`${prop.name}\` is typed ${type}, which Snoop cannot set to a state value.`,
        });
      }
      continue;
    }

    if (UNION_NAMES.has(prop.name.toLowerCase()) && spec.kind === 'select' && spec.options) {
      const fallback = prop.defaultValue?.replace(/^['"]|['"]$/g, '');
      for (const option of spec.options) {
        if (String(option) === fallback) continue;
        add({
          id: `${prop.name}:${String(option)}`,
          label: `${words(prop.name)}: ${String(option)}`,
          source: 'EXTRACTED',
          reason: `\`${prop.name}\` is a union that includes "${String(option)}".`,
          props: { [prop.name]: option },
        });
      }
      continue;
    }

    if (spec.kind === 'json' && spec.shape === 'array' && prop.name !== 'children') {
      add({
        id: `empty:${prop.name}`,
        label: `Empty (${prop.name})`,
        source: 'INFERRED',
        reason: `\`${prop.name}\` is an array; an empty list is the usual empty state.`,
        props: { [prop.name]: [] },
      });
    }
  }

  for (const need of needs ?? []) {
    if (!DATA_HOOK.test(need.symbol)) continue;
    unreproducible.push({
      id: `data:${need.symbol}`,
      label: 'Loading and error',
      reason: `Come from ${need.symbol}, which needs a server or provider data.`,
    });
  }

  return { states: orderStates(states), unreproducible };
}

/** The four common states lead, in this order; everything else follows in detection order. */
const LEADING_ORDER = ['loading', 'error', 'empty', 'disabled'] as const;

/** Rank of a state id: its leading family, or after them all. `empty:items` ranks as `empty`. */
export function stateRank(id: string): number {
  const head = id.split(':')[0] ?? id;
  const index = (LEADING_ORDER as readonly string[]).indexOf(head);
  return index === -1 ? LEADING_ORDER.length : index;
}

/** Loading, Error, Empty, Disabled first, then the rest; stable within a rank. */
export function orderStates<T extends { id: string }>(states: readonly T[]): T[] {
  return states
    .map((state, index) => ({ state, index }))
    .sort((a, b) => stateRank(a.state.id) - stateRank(b.state.id) || a.index - b.index)
    .map((entry) => entry.state);
}

/** The states the compare grid shows: the user's checks, else the first few detected. */
export function checkedStates(
  detected: readonly DetectedState[],
  checked: readonly string[] | undefined,
): DetectedState[] {
  const picked =
    checked === undefined
      ? detected.slice(0, MAX_COMPARE_STATES)
      : detected.filter((state) => checked.includes(state.id));
  return picked.slice(0, MAX_COMPARE_STATES);
}

/** Toggle one state in the checked list, never exceeding the compare limit. */
export function toggleChecked(
  detected: readonly DetectedState[],
  checked: readonly string[] | undefined,
  id: string,
): string[] {
  const current = checkedStates(detected, checked).map((state) => state.id);
  if (current.includes(id)) return current.filter((entry) => entry !== id);
  return current.length >= MAX_COMPARE_STATES ? current : [...current, id];
}

/** One tile of the compare grid. */
export interface CompareTile {
  id: string;
  label: string;
  /** `Extracted` or `Inferred`. */
  sourceLabel: string;
  props: Readonly<Record<string, unknown>>;
}

const SOURCE_LABEL: Record<StateSource, string> = { EXTRACTED: 'Extracted', INFERRED: 'Inferred' };

export function sourceLabelOf(source: StateSource): string {
  return SOURCE_LABEL[source];
}

/** One tile per checked state. User overrides apply to every tile, state props win. Default is Preview one. */
export function compareTiles(
  checked: readonly DetectedState[],
  overrides: Readonly<Record<string, unknown>>,
): CompareTile[] {
  return checked.map((state) => ({
    id: state.id,
    label: state.label,
    sourceLabel: sourceLabelOf(state.source),
    props: { ...overrides, ...state.props },
  }));
}
