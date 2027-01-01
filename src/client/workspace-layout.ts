import type { InspectorTab } from './inspector-tabs.js';

/** Inspector sections of the 0.6.0 workspace layout and the tabs each one groups. */
export type InspectorSection = 'properties' | 'appearance' | 'code' | 'quality';

export const INSPECTOR_SECTIONS: readonly {
  id: InspectorSection;
  label: string;
  tabs: readonly InspectorTab[];
}[] = [
  { id: 'properties', label: 'Properties', tabs: ['props', 'states', 'scenarios', 'providers'] },
  { id: 'appearance', label: 'Appearance', tabs: ['styles', 'cascade', 'impact', 'tokens'] },
  { id: 'code', label: 'Code', tabs: ['code', 'usages'] },
  { id: 'quality', label: 'Quality', tabs: ['issues'] },
];

/** Section tab label; Quality carries the selected component's issue count. */
export function sectionLabel(id: InspectorSection, issueCount = 0): string {
  const label = INSPECTOR_SECTIONS.find((section) => section.id === id)?.label ?? id;
  return id === 'quality' ? `${label} · ${issueCount}` : label;
}

/** The section that contains an inspector tab, or undefined for tabs with no section. */
export function sectionForTab(tab: InspectorTab): InspectorSection | undefined {
  return INSPECTOR_SECTIONS.find((section) => section.tabs.includes(tab))?.id;
}

export type DrawerTab = 'diagnostics' | 'tests';

export interface DrawerTabInput {
  /** The tab the user last chose, if any. */
  requested?: DrawerTab | undefined;
  testsLoading: boolean;
  hasTestResult: boolean;
}

/** Pick the drawer tab to show: an explicit choice wins, then test activity, else diagnostics. */
export function selectDrawerTab(input: DrawerTabInput): DrawerTab {
  if (input.requested) return input.requested;
  return input.testsLoading || input.hasTestResult ? 'tests' : 'diagnostics';
}

/** Summary text for the header: component and issue counts, or a waiting message. */
export function headerSummary(
  componentCount: number | null,
  issueCount: number,
  knownCount = 0,
): string {
  if (componentCount === null) return 'Waiting for the first scan';
  const issues = `${componentCount} components · ${issueCount} ${issueCount === 1 ? 'issue' : 'issues'}`;
  // Calm by default: findings in the baseline are hidden, but never silently.
  return knownCount > 0 ? `${issues} · ${knownCount} known` : issues;
}

/**
 * Whether the isolated canvas can be shown: the Vite plugin serves one
 * (`canvas: true`), or the app serves its own (`canvasUrl`, the Next.js
 * dev-only route). Before the session loads, the canvas is assumed available.
 */
export function canvasAvailable(
  session: { canvas?: boolean; canvasUrl?: string } | null | undefined,
): boolean {
  if (!session) return true;
  return session.canvas !== false || Boolean(session.canvasUrl);
}
