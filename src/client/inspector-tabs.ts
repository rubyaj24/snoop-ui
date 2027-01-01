/** Inspector sub-views. Each belongs to exactly one section (see workspace-layout.ts). */
export type InspectorTab =
  | 'props'
  | 'states'
  | 'scenarios'
  | 'providers'
  | 'styles'
  | 'cascade'
  | 'impact'
  | 'tokens'
  | 'code'
  | 'usages'
  | 'issues';

const LABELS: Record<InspectorTab, string> = {
  props: 'Props',
  states: 'States',
  scenarios: 'Scenarios',
  providers: 'Providers',
  styles: 'Styles',
  cascade: 'Cascade',
  impact: 'Impact',
  tokens: 'Tokens',
  code: 'Source',
  usages: 'Usages',
  issues: 'Issues',
};

export function tabLabel(tab: InspectorTab): string {
  return LABELS[tab];
}

/** What the inspector knows about the selection, used to pick a compact empty state. */
export type InspectorSelectionState = 'none' | 'not-rendered' | 'rendered';

export function selectionState(
  hasSelection: boolean,
  hasRenderedElement: boolean,
): InspectorSelectionState {
  if (!hasSelection) return 'none';
  return hasRenderedElement ? 'rendered' : 'not-rendered';
}
