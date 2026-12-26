export type InspectorTab =
  'props' | 'styles' | 'issues' | 'tests' | 'states' | 'cascade' | 'impact';

export const PRIMARY_TABS = ['props', 'styles', 'issues', 'tests'] as const;
export const OVERFLOW_TABS = ['states', 'cascade', 'impact'] as const;

const LABELS: Record<InspectorTab, string> = {
  props: 'Props',
  styles: 'Styles',
  issues: 'Issues',
  tests: 'Tests',
  states: 'States',
  cascade: 'Cascade',
  impact: 'Impact',
};

export function isOverflowTab(tab: InspectorTab): boolean {
  return (OVERFLOW_TABS as readonly string[]).includes(tab);
}

export function tabLabel(tab: InspectorTab, issueCount = 0): string {
  return tab === 'issues' ? `${LABELS.issues} · ${issueCount}` : LABELS[tab];
}

/** Label for the overflow button: the active overflow section's name, else "More". */
export function moreLabel(active: InspectorTab): string {
  return isOverflowTab(active) ? LABELS[active] : 'More';
}
