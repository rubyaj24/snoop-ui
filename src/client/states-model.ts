import type { PseudoState } from '@snoopui/core/runtime/protocol.js';

export const PSEUDO_STATES: readonly PseudoState[] = [
  'hover',
  'focus',
  'active',
  'focus-visible',
  'focus-within',
];

/** Forced pseudo-states per element source (`file:line:col`). */
export type ForcedStates = Readonly<Record<string, readonly PseudoState[]>>;

/** Return `current` with one pseudo-state switched on or off for `src`. */
export function withPseudo(
  current: ForcedStates,
  src: string,
  pseudo: PseudoState,
  enabled: boolean,
): ForcedStates {
  const set = new Set(current[src] ?? []);

  if (enabled) {
    set.add(pseudo);
  } else {
    set.delete(pseudo);
  }

  const next: Record<string, readonly PseudoState[]> = { ...current };

  if (set.size === 0) {
    delete next[src];
  } else {
    next[src] = PSEUDO_STATES.filter((state) => set.has(state));
  }

  return next;
}

/**
 * The agent forces states on one element at a time, the selected one, and
 * drops them when the selection moves. The panel mirrors that: only `src`
 * keeps its checked boxes.
 */
export function keepOnly(current: ForcedStates, src: string | undefined): ForcedStates {
  const kept = src === undefined ? undefined : current[src];
  return src !== undefined && kept ? { [src]: kept } : {};
}

const VARIANT_CLASS = /^(?:(?:variant|state|mode|theme)-|size-(?:xs|sm|md|lg|xl|\d*xl)$)/i;

/** Classes that look like variant modifiers, such as `variant-primary` or `size-lg`. Tailwind utilities like `size-4` are not matched. */
export function variantClasses(classes: readonly string[]): string[] {
  return classes.filter((name) => VARIANT_CLASS.test(name));
}

/** What the Pseudo-states section says while no element is measured yet. */
export function noElementMessage(componentSelected: boolean): string {
  return componentSelected
    ? 'Pseudo-states need a rendered element. Waiting for the canvas to report one…'
    : 'Select a component to inspect its states and variants.';
}
