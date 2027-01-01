import { useMemo, useState } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import {
  checkedStates,
  detectStates,
  toggleChecked,
  type DetectedState,
  type StateDetection,
} from './states-detect.js';

export type PreviewMode = 'one' | 'compare';

export interface CompareStatesApi {
  mode: PreviewMode;
  setMode(mode: PreviewMode): void;
  detection: StateDetection;
  /** The states the compare grid shows. */
  checked: readonly DetectedState[];
  toggle(id: string): void;
}

/**
 * Reproducible states of the selected component and the compare selection,
 * kept in memory per component. Compare mode only applies while the component
 * has at least one detected state.
 */
export function useCompareStates(
  selected: ComponentNode | null,
  needs: readonly { symbol: string }[] | undefined,
): CompareStatesApi {
  const [mode, setMode] = useState<PreviewMode>('one');
  const [byComponent, setByComponent] = useState<Record<string, string[]>>({});
  const detection = useMemo(() => detectStates(selected?.props, needs), [selected?.props, needs]);
  const id = selected?.id ?? '';
  const stored = byComponent[id];
  return {
    mode: detection.states.length > 0 ? mode : 'one',
    setMode,
    detection,
    checked: checkedStates(detection.states, stored),
    toggle: (stateId) =>
      setByComponent((current) => ({
        ...current,
        [id]: toggleChecked(detection.states, current[id], stateId),
      })),
  };
}
