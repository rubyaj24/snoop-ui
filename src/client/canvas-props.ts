import type { Prop } from '@snoopui/core/schema/manifest.js';

/** JSON-safe value the isolated canvas can receive through its `?props=` query. */
export type PlaceholderValue = string | number | boolean;

export interface CanvasPropsPlan {
  /** Props to send to the canvas. Empty when nothing needs a placeholder. */
  props: Record<string, PlaceholderValue>;
  /** Names filled with a placeholder, in declaration order. */
  filled: string[];
  /** Required props that cannot be expressed as JSON (functions, objects, arrays…). */
  unfilled: string[];
}

const STRING_LITERAL = /^'([^']*)'|^"([^"]*)"/;

function title(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Pick a placeholder for one declared prop from its react-docgen type string.
 * Returns undefined when the type has no honest JSON placeholder.
 */
export function placeholderFor(prop: Prop, componentName: string): PlaceholderValue | undefined {
  const type = (prop.type ?? '').trim();
  if (prop.name === 'children') {
    // Text is a valid ReactNode, so a label makes the component visible.
    return /=>|\bfunction\b/.test(type) ? undefined : componentName;
  }
  if (type === '' || type === 'string' || /^(React\.)?ReactNode$/.test(type)) {
    return title(prop.name);
  }
  if (type === 'number') return 0;
  if (type === 'boolean') return false;
  // A union of string literals, e.g. 'primary' | 'ghost': use the first member.
  const literal = STRING_LITERAL.exec(type);
  if (literal && type.split('|').every((part) => STRING_LITERAL.test(part.trim()))) {
    return literal[1] ?? literal[2] ?? '';
  }
  return undefined;
}

/**
 * Placeholder props for rendering a component in the isolated canvas. Only
 * required props and `children` are filled; optional props keep the
 * component's own defaults. Values come from the scanned props table, never
 * from React internals.
 */
export function planCanvasProps(
  props: readonly Prop[] | undefined,
  componentName: string,
): CanvasPropsPlan {
  const plan: CanvasPropsPlan = { props: {}, filled: [], unfilled: [] };
  for (const prop of props ?? []) {
    if (!prop.required && prop.name !== 'children') continue;
    const value = placeholderFor(prop, componentName);
    if (value === undefined) {
      if (prop.required) plan.unfilled.push(prop.name);
      continue;
    }
    plan.props[prop.name] = value;
    plan.filled.push(prop.name);
  }
  return plan;
}

/** Layers that can supply a prop after the placeholders, lowest precedence first. */
export interface PropLayers {
  /** Props with a literal default in the source. */
  defaults?: Readonly<Record<string, unknown>> | undefined;
  /** Configured fixtures for this component, by prop name. */
  fixtures?: Readonly<Record<string, unknown>> | undefined;
  /** Args of the story the canvas renders. */
  storyArgs?: Readonly<Record<string, unknown>> | undefined;
  /** The user's live prop overrides, scenarios included. */
  overrides?: Readonly<Record<string, unknown>> | undefined;
  /** Props of one compare tile's state. */
  tile?: Readonly<Record<string, unknown>> | undefined;
}

/**
 * Required props that still have no value once every layer is applied
 * (placeholders < defaults < fixtures < story args < overrides < tile state).
 * A prop counts as supplied when a layer names it, whatever its value.
 */
export function missingRequired(unfilled: readonly string[], layers: PropLayers): string[] {
  const all = [layers.defaults, layers.fixtures, layers.storyArgs, layers.overrides, layers.tile];
  return unfilled.filter((name) => !all.some((layer) => layer && Object.hasOwn(layer, name)));
}

/** The plan with `unfilled` reduced to the props no layer supplies. */
export function withLayers(
  plan: CanvasPropsPlan | null,
  layers: PropLayers,
): CanvasPropsPlan | null {
  return plan ? { ...plan, unfilled: missingRequired(plan.unfilled, layers) } : null;
}

/** Canvas URL for a component, with placeholder props when it needs any. */
export function canvasUrlFor(
  base: string,
  componentId: string | null,
  plan: CanvasPropsPlan | null,
): string {
  if (!componentId) return base;
  const params = new URLSearchParams({ component: componentId });
  if (plan && plan.filled.length > 0) params.set('props', JSON.stringify(plan.props));
  return `${base}?${params.toString()}`;
}

/** Plain-language note shown above the canvas, or null when no placeholders were used. */
export function canvasPropsNotice(plan: CanvasPropsPlan | null): string | null {
  if (!plan || (plan.filled.length === 0 && plan.unfilled.length === 0)) return null;
  const parts: string[] = [];
  if (plan.filled.length > 0) {
    parts.push(`Rendered with placeholder props: ${plan.filled.join(', ')}.`);
  }
  if (plan.unfilled.length > 0) {
    parts.push(`Missing required props that need real values: ${plan.unfilled.join(', ')}.`);
  }
  return parts.join(' ');
}
