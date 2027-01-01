import type { Prop } from '@snoopui/core/schema/manifest.js';
import {
  CANVAS_DASHBOARD_SOURCE,
  FUNCTION_MARKER_KEY,
  MAX_OVERRIDE_BYTES,
  isCanvasPropsMessage,
  isJsonValue,
  type CanvasPropsMessage,
} from '@snoopui/core/runtime/canvas-protocol.js';
import { variantClasses } from './states-model.js';

/**
 * Prop controls for the isolated canvas. Everything here is a preview: values
 * live in dashboard memory and travel to the canvas as JSON. Nothing is
 * written to disk or to source.
 */

export type ControlKind =
  'string' | 'number' | 'boolean' | 'select' | 'json' | 'function' | 'node' | 'readonly';

export type JsonShape = 'array' | 'object' | 'any';

export type OptionValue = string | number;

export interface ControlSpec {
  name: string;
  /** The type text the scanner read, when it read one. */
  type: string | undefined;
  required: boolean;
  /** The default as written in source, e.g. `'md'`. */
  defaultValue: string | undefined;
  kind: ControlKind;
  /** `select` only. */
  options?: OptionValue[];
  /** `json` only: what the value must be. */
  shape?: JsonShape;
  /** `readonly` only: why there is no input. */
  reason?: string;
}

/** The overrides of one component: prop name to JSON value or function marker. */
export type Overrides = Readonly<Record<string, unknown>>;

/** Overrides by component id. The single seam a saved-scenarios feature can later read and write. */
export type OverridesByComponent = Readonly<Record<string, Overrides>>;

const NODE_TYPE = /^(?:React\.)?(?:ReactNode|ReactElement|ReactText|ReactChild)$|^JSX\.Element$/;
const FUNCTION_TYPE =
  /^\(.*\)\s*=>|^(?:React\.)?Function$|Handler(?:<.*>)?$|Callback$|^(?:React\.)?Dispatch</;
const ARRAY_TYPE = /\[\]$|^(?:readonly\s+)?(?:Array|ReadonlyArray|Set)<|^\[.*\]$/;
const OBJECT_TYPE = /^\{[\s\S]*\}$|^(?:Record|Partial|Readonly|Pick|Omit|Required)<|^object$/;
const UNREPRESENTABLE: readonly { test: RegExp; reason: string }[] = [
  { test: /\bRef(?:Object|Callback)?\b|\bForwardedRef\b/, reason: 'Refs are created by React.' },
  {
    test: /\b(?:ElementType|ComponentType|ComponentClass|FunctionComponent|FC)\b/,
    reason: 'Component types cannot be sent as JSON.',
  },
  {
    test: /^(?:HTML|SVG)?\w*Element$|^(?:Window|Document|Node|Event|File|Blob|FormData)\b/,
    reason: 'DOM objects cannot be sent as JSON.',
  },
  {
    test: /^(?:Date|Map|Set|WeakMap|WeakSet|Promise|Symbol|symbol|bigint|BigInt)\b/,
    reason: 'This type is not JSON.',
  },
  { test: /^(?:typeof|keyof)\b/, reason: 'Snoop cannot derive the values of this type.' },
];
const GENERIC_PARAM = /^[A-Z]\w?$/;

/** Split a union on its top-level `|`, ignoring bars inside quotes, brackets and generics. */
export function splitUnion(type: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (const char of type) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      current += char;
    } else if ('([{<'.includes(char)) {
      depth += 1;
      current += char;
    } else if (')]}>'.includes(char)) {
      // `=>` is an arrow, not a closing bracket.
      if (!(char === '>' && current.endsWith('='))) depth = Math.max(0, depth - 1);
      current += char;
    } else if (char === '|' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter((part) => part !== '');
}

function stringLiteral(member: string): string | undefined {
  const match = /^(?:'([^']*)'|"([^"]*)")$/.exec(member);
  return match ? (match[1] ?? match[2] ?? '') : undefined;
}

function numberLiteral(member: string): number | undefined {
  return /^-?\d+(?:\.\d+)?$/.test(member) ? Number(member) : undefined;
}

/** Unquote a default such as `'md'`; undefined when it is not a plain literal. */
export function literalDefault(value: string | undefined): OptionValue | boolean | undefined {
  if (value === undefined) return undefined;
  const text = value.trim();
  const string = stringLiteral(text);
  if (string !== undefined) return string;
  const number = numberLiteral(text);
  if (number !== undefined) return number;
  if (text === 'true') return true;
  if (text === 'false') return false;
  return undefined;
}

function classifyMember(member: string): Pick<ControlSpec, 'kind' | 'shape' | 'reason'> {
  if (member === 'string') return { kind: 'string' };
  if (member === 'number') return { kind: 'number' };
  if (member === 'boolean' || member === 'true' || member === 'false') return { kind: 'boolean' };
  if (NODE_TYPE.test(member)) return { kind: 'node' };
  if (member.startsWith('{')) return { kind: 'json', shape: 'object' };
  if (FUNCTION_TYPE.test(member)) return { kind: 'function' };
  for (const entry of UNREPRESENTABLE) {
    if (entry.test.test(member)) return { kind: 'readonly', reason: entry.reason };
  }
  if (ARRAY_TYPE.test(member)) return { kind: 'json', shape: 'array' };
  if (OBJECT_TYPE.test(member)) return { kind: 'json', shape: 'object' };
  if (member === 'any' || member === 'unknown') return { kind: 'json', shape: 'any' };
  if (GENERIC_PARAM.test(member)) {
    return { kind: 'readonly', reason: 'Generic type: the real type depends on the caller.' };
  }
  // A named type such as `Post` or `User`: an interface or alias, edited as JSON.
  if (/^[A-Z][\w.]*(?:<.*>)?$/.test(member)) return { kind: 'json', shape: 'object' };
  return { kind: 'readonly', reason: `Snoop cannot build a control for ${member}.` };
}

/** Choose the control for one declared prop from its scanned type, default and name. */
export function controlFor(prop: Prop): ControlSpec {
  const base = {
    name: prop.name,
    type: prop.type,
    required: prop.required,
    defaultValue: prop.defaultValue,
  };
  const members = splitUnion(prop.type ?? '').filter(
    (member) => member !== 'undefined' && member !== 'null',
  );

  if (members.length === 0) {
    if (prop.type !== undefined && prop.type.trim() !== '') {
      return { ...base, kind: 'readonly', reason: 'This prop only accepts an empty value.' };
    }
    if (prop.name === 'children') return { ...base, kind: 'node' };
    if (/^on[A-Z]/.test(prop.name)) return { ...base, kind: 'function' };
    const fallback = literalDefault(prop.defaultValue);
    if (typeof fallback === 'string') return { ...base, kind: 'string' };
    if (typeof fallback === 'number') return { ...base, kind: 'number' };
    if (typeof fallback === 'boolean') return { ...base, kind: 'boolean' };
    return {
      ...base,
      kind: 'readonly',
      reason: 'The scanner did not detect a type for this prop.',
    };
  }

  // Literal unions become a select.
  const strings = members.map(stringLiteral);
  if (members.length > 1 && strings.every((value) => value !== undefined)) {
    return { ...base, kind: 'select', options: strings as string[] };
  }
  const numbers = members.map(numberLiteral);
  if (members.length > 1 && numbers.every((value) => value !== undefined)) {
    return { ...base, kind: 'select', options: numbers as number[] };
  }
  if (members.length === 1) {
    const only = members[0] as string;
    const literal = stringLiteral(only);
    if (literal !== undefined) return { ...base, kind: 'select', options: [literal] };
    return { ...base, ...classifyMember(only) };
  }
  // `true | false`, `string | ReactNode`, `string | number`, functions with a fallback…
  if (members.every((member) => member === 'true' || member === 'false' || member === 'boolean')) {
    return { ...base, kind: 'boolean' };
  }
  if (
    members.some((member) => NODE_TYPE.test(member)) &&
    members.every((member) => NODE_TYPE.test(member) || member === 'string' || member === 'number')
  ) {
    return { ...base, kind: 'node' };
  }
  const kinds = members.map((member) => classifyMember(member));
  const function_ = kinds.find((entry) => entry.kind === 'function');
  if (function_) return { ...base, kind: 'function' };
  const blocked = kinds.find((entry) => entry.kind === 'readonly');
  if (blocked) return { ...base, kind: 'readonly', reason: blocked.reason ?? 'Unsupported type.' };
  return { ...base, kind: 'json', shape: 'any' };
}

/** One control per declared prop, in declaration order. */
export function planControls(props: readonly Prop[] | undefined): ControlSpec[] {
  return (props ?? []).map(controlFor);
}

export type ParsedInput = { ok: true; value: unknown } | { ok: false; error: string };

/** Turn what the user typed into an override value, or a plain-language error. */
export function parseControlInput(spec: ControlSpec, text: string): ParsedInput {
  switch (spec.kind) {
    case 'string':
    case 'node':
      if (text.length > MAX_OVERRIDE_BYTES) return { ok: false, error: 'This value is too large.' };
      return { ok: true, value: text };
    case 'number': {
      const trimmed = text.trim();
      if (trimmed === '') return { ok: false, error: 'Enter a number, or reset this prop.' };
      const value = Number(trimmed);
      return Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, error: `"${trimmed}" is not a number.` };
    }
    case 'select': {
      const match = (spec.options ?? []).find((option) => String(option) === text);
      return match === undefined
        ? { ok: false, error: `"${text}" is not one of the allowed values.` }
        : { ok: true, value: match };
    }
    case 'json':
      return parseJsonInput(text, spec.shape ?? 'any');
    default:
      return { ok: false, error: 'This prop has no editable input.' };
  }
}

/** Whether a stored override still fits the prop's current control. */
export function overrideFitsControl(spec: ControlSpec | undefined, value: unknown): boolean {
  if (!spec) return false;
  switch (spec.kind) {
    case 'string':
    case 'node':
      return typeof value === 'string' && parseControlInput(spec, value).ok;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'select':
      return (
        (typeof value === 'string' || typeof value === 'number') &&
        parseControlInput(spec, String(value)).ok
      );
    case 'json':
      return parseControlInput(spec, JSON.stringify(value) ?? '').ok;
    case 'function':
      return isFunctionMarker(value);
    default:
      return false;
  }
}

/** Split saved overrides into those the current controls accept and the names they do not. */
export function applicableOverrides(
  specs: readonly ControlSpec[],
  overrides: Overrides,
): { applied: Record<string, unknown>; skipped: string[] } {
  const applied: Record<string, unknown> = {};
  const skipped: string[] = [];
  for (const [name, value] of Object.entries(overrides)) {
    if (
      overrideFitsControl(
        specs.find((spec) => spec.name === name),
        value,
      )
    )
      applied[name] = value;
    else skipped.push(name);
  }
  return { applied, skipped };
}

function parseJsonInput(text: string, shape: JsonShape): ParsedInput {
  if (text.trim() === '') return { ok: false, error: 'Enter JSON, or reset this prop.' };
  if (text.length > MAX_OVERRIDE_BYTES) return { ok: false, error: 'This value is too large.' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    return { ok: false, error: `Invalid JSON: ${detail}` };
  }
  if (!isJsonValue(value)) return { ok: false, error: 'Only plain JSON values are allowed.' };
  if (shape === 'array' && !Array.isArray(value)) {
    return { ok: false, error: 'This prop takes an array, such as [1, 2].' };
  }
  if (shape === 'object' && (value === null || typeof value !== 'object' || Array.isArray(value))) {
    return { ok: false, error: 'This prop takes an object, such as { "id": 1 }.' };
  }
  return { ok: true, value };
}

/** The marker the canvas turns into a logging stub. */
export function functionMarker(): Record<string, true> {
  return { [FUNCTION_MARKER_KEY]: true };
}

export function isFunctionMarker(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>)[FUNCTION_MARKER_KEY] === true
  );
}

/** Text for a JSON editor: the override, else the fixture value, else nothing. */
export function formatJson(value: unknown): string {
  if (value === undefined) return '';
  return JSON.stringify(value, null, 2);
}

export function withOverride(
  all: OverridesByComponent,
  componentId: string,
  name: string,
  value: unknown,
): OverridesByComponent {
  return { ...all, [componentId]: { ...all[componentId], [name]: value } };
}

export function withoutOverride(
  all: OverridesByComponent,
  componentId: string,
  name: string,
): OverridesByComponent {
  const current = { ...all[componentId] };
  delete current[name];
  return withOverrides(all, componentId, current);
}

export function withOverrides(
  all: OverridesByComponent,
  componentId: string,
  next: Overrides,
): OverridesByComponent {
  const copy = { ...all };
  if (Object.keys(next).length === 0) delete copy[componentId];
  else copy[componentId] = next;
  return copy;
}

export function overrideCount(overrides: Overrides | undefined): number {
  return overrides ? Object.keys(overrides).length : 0;
}

/** `2 preview overrides · Source unchanged` */
export function overrideSummary(count: number): string {
  return `${count} preview override${count === 1 ? '' : 's'} · Source unchanged`;
}

/** The dashboard-to-canvas message for one component's full override set. */
export function propsMessage(
  componentId: string,
  overrides: Overrides | undefined,
): CanvasPropsMessage {
  return {
    source: CANVAS_DASHBOARD_SOURCE,
    type: 'props',
    component: componentId,
    props: { ...overrides },
  };
}

export type ValueSource = 'override' | 'story' | 'fixture' | 'placeholder' | 'default' | 'none';

export interface EffectiveValue {
  source: ValueSource;
  /** Known value. Undefined for a module fixture (resolved in the canvas) or when nothing is set. */
  value: unknown;
  /** Label for a module fixture, for example `./data#samplePost`. */
  fixtureRef?: string;
}

type FixtureLike = { value: unknown } | { module: string; export: string };

/**
 * What the canvas will use for a prop, by precedence:
 * defaults (placeholders, source defaults) < fixtures < story args < overrides.
 */
export function effectiveValue(
  spec: ControlSpec,
  overrides: Overrides | undefined,
  fixtures: Readonly<Record<string, FixtureLike>> | undefined,
  placeholders: Readonly<Record<string, unknown>> | undefined,
  storyArgs?: Readonly<Record<string, unknown>>,
): EffectiveValue {
  if (overrides && Object.hasOwn(overrides, spec.name)) {
    return { source: 'override', value: overrides[spec.name] };
  }
  if (storyArgs && Object.hasOwn(storyArgs, spec.name)) {
    return { source: 'story', value: storyArgs[spec.name] };
  }
  const fixture = fixtures?.[spec.name];
  if (fixture) {
    return 'module' in fixture
      ? { source: 'fixture', value: undefined, fixtureRef: `${fixture.module}#${fixture.export}` }
      : { source: 'fixture', value: fixture.value };
  }
  if (placeholders && Object.hasOwn(placeholders, spec.name)) {
    return { source: 'placeholder', value: placeholders[spec.name] };
  }
  const fallback = literalDefault(spec.defaultValue);
  if (fallback !== undefined) return { source: 'default', value: fallback };
  return { source: 'none', value: undefined };
}

export interface VariantOption {
  value: string;
  /** Option is the value in use right now. */
  active: boolean;
  /** Option is the component's own default. */
  isDefault: boolean;
}

export interface VariantGroup {
  prop: string;
  /** EXTRACTED: a union of literals in the props table. INFERRED: class names on the rendered element. */
  confidence: 'EXTRACTED' | 'INFERRED';
  options: VariantOption[];
}

const MAX_VARIANT_OPTIONS = 8;

/**
 * Variant groups for the switcher. EXTRACTED groups come from string-literal
 * union props. INFERRED groups come from class prefixes (`variant-primary`)
 * that name an existing string prop the scanner typed loosely or not at all.
 * `current` is the value each prop has now, by name.
 */
export function variantGroups(
  props: readonly Prop[] | undefined,
  classes: readonly string[],
  current: Readonly<Record<string, unknown>>,
): VariantGroup[] {
  const groups: VariantGroup[] = [];
  const specs = planControls(props);
  const taken = new Set<string>();

  for (const spec of specs) {
    const options = spec.options?.filter((option): option is string => typeof option === 'string');
    if (spec.kind !== 'select' || !options || options.length < 2) continue;
    if (options.length > MAX_VARIANT_OPTIONS) continue;
    const fallback = literalDefault(spec.defaultValue);
    const now = current[spec.name] ?? fallback;
    taken.add(spec.name);
    groups.push({
      prop: spec.name,
      confidence: 'EXTRACTED',
      options: options.map((value) => ({
        value,
        active: now === value,
        isDefault: fallback === value,
      })),
    });
  }

  const byPrefix = new Map<string, string[]>();
  for (const name of variantClasses(classes)) {
    const dash = name.indexOf('-');
    const prefix = name.slice(0, dash);
    const value = name.slice(dash + 1);
    if (value === '') continue;
    byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), value]);
  }
  for (const [prefix, values] of [...byPrefix].sort((a, b) => a[0].localeCompare(b[0]))) {
    const spec = specs.find((item) => item.name === prefix);
    if (!spec || taken.has(prefix) || (spec.kind !== 'string' && spec.kind !== 'json')) continue;
    const fallback = literalDefault(spec.defaultValue);
    const now = current[prefix] ?? fallback;
    const unique = [...new Set(values)].sort();
    groups.push({
      prop: prefix,
      confidence: 'INFERRED',
      options: unique.map((value) => ({
        value,
        active: now === value,
        isDefault: fallback === value,
      })),
    });
  }
  return groups;
}

/** Call log entry shown under a function control. */
export interface CallEntry {
  prop: string;
  args: unknown[];
}

const MAX_CALLS = 20;

export function appendCall(
  log: Readonly<Record<string, readonly CallEntry[]>>,
  componentId: string,
  entry: CallEntry,
): Record<string, readonly CallEntry[]> {
  return { ...log, [componentId]: [...(log[componentId] ?? []), entry].slice(-MAX_CALLS) };
}

/** `onOpen("p1")` */
export function formatCall(entry: CallEntry): string {
  const args = entry.args.map((arg) => JSON.stringify(arg)).join(', ');
  return `${entry.prop}(${args})`;
}

export type RejectedOverrides = Readonly<Record<string, string>>;

/**
 * Split overrides into what the canvas will accept and what it will not, so one
 * bad prop never blocks the others. Props are kept in order until the combined
 * size reaches the cap.
 */
export function deliverableOverrides(
  componentId: string,
  overrides: Overrides | undefined,
): { props: Record<string, unknown>; rejected: RejectedOverrides } {
  const props: Record<string, unknown> = {};
  const rejected: Record<string, string> = {};
  let size = 2;
  for (const [name, value] of Object.entries(overrides ?? {})) {
    const single = propsMessage(componentId, { [name]: value });
    const length = isCanvasPropsMessage(single) ? JSON.stringify(single.props).length : -1;
    if (length < 0) rejected[name] = 'not sent to the canvas: invalid';
    else if (size + length > MAX_OVERRIDE_BYTES)
      rejected[name] = 'not sent to the canvas: too large';
    else {
      props[name] = value;
      size += length;
    }
  }
  return { props, rejected };
}

/** Bounds for one logged call, matching the canvas's own truncation. */
const MAX_CALL_STRING = 200;
const MAX_CALL_ARGS = 10;

function boundArg(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value.length > MAX_CALL_STRING ? `${value.slice(0, MAX_CALL_STRING)}…` : value;
  }
  if (depth >= 4) return '[nested]';
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => boundArg(item, depth + 1));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 20)
        .map(([key, item]) => [key.slice(0, MAX_CALL_STRING), boundArg(item, depth + 1)]),
    );
  }
  return value;
}

/** Bound what a canvas frame sent before the dashboard keeps it. */
export function boundCallArgs(args: readonly unknown[]): unknown[] {
  return args.slice(0, MAX_CALL_ARGS).map((arg) => boundArg(arg));
}
