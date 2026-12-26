import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { DiagnosticCounts } from './tree.js';
import type { RouteResult } from './types.js';

export type StatusFilter = 'all' | 'issues' | 'unused';

export const STATUS_FILTERS: readonly { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'issues', label: 'Issues' },
  { id: 'unused', label: 'Unused' },
];

/** Keep nodes matching the status filter, using only existing counts and dead ids. */
export function filterByStatus(
  nodes: readonly ComponentNode[],
  filter: StatusFilter,
  diagnosticCounts: ReadonlyMap<string, DiagnosticCounts>,
  deadIds: ReadonlySet<string>,
): ComponentNode[] {
  if (filter === 'all') return [...nodes];
  if (filter === 'unused') return nodes.filter((node) => deadIds.has(node.id));
  return nodes.filter((node) => (diagnosticCounts.get(node.id)?.total ?? 0) > 0);
}

/** One-line status for a discovered route: not swept, clear, or an issue count. */
export function routeStatus(
  route: string,
  routeResults: ReadonlyMap<string, RouteResult>,
): { label: string; hasIssues: boolean; swept: boolean } {
  const result = routeResults.get(route);
  if (!result) return { label: 'Not swept', hasIssues: false, swept: false };
  const count = result.diagnostics.length;
  return count > 0
    ? { label: `${count} ${count === 1 ? 'issue' : 'issues'}`, hasIssues: true, swept: true }
    : { label: 'Clear', hasIssues: false, swept: true };
}
