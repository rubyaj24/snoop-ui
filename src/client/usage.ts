/**
 * Pure helpers for the `/ui/usage` panel. They read the manifest's `renders`
 * and `imports` edges, `usageMap`, `deadComponents`, and `unusedExports`, and
 * derive usage frequency and clusters on the client. Types are structural so the
 * helpers do not depend on the schema module.
 */

import type { UsageSiteInput } from './component-usages.js';

export interface UsageNode {
  id: string;
  name: string;
  file: string;
  exportName?: string;
}

export interface UsageEdge {
  from: string;
  to: string;
  relation: 'renders' | 'imports';
}

export interface UsageManifest {
  nodes: readonly UsageNode[];
  edges: readonly UsageEdge[];
  usageMap?: Readonly<Record<string, readonly string[]>>;
  usageSites?: readonly UsageSiteInput[];
  deadComponents?: readonly { id: string }[];
  unusedExports?: readonly { file: string; exportName: string; reason: string }[];
}

export type ClusterId = 'unused' | 'single' | 'shared' | 'hub';

export interface UsageRow {
  id: string;
  name: string;
  file: string;
  /** Distinct components that render this one directly. */
  usedBy: string[];
  /** Distinct components this one renders directly. */
  renders: string[];
  /** Distinct components this one imports (single-component modules only). */
  imports: string[];
  /** Components that render this one directly or transitively (`usageMap`). */
  transitiveUsers: number;
  /** JSX call sites recorded in `usageSites`. */
  callSites: number;
  dead: boolean;
  unusedExport?: string;
  cluster: ClusterId;
}

export interface UsageCluster {
  id: ClusterId;
  label: string;
  description: string;
  rows: UsageRow[];
}

export const CLUSTER_DEFS: readonly { id: ClusterId; label: string; description: string }[] = [
  { id: 'hub', label: 'Hubs', description: 'Rendered by 5 or more components' },
  { id: 'shared', label: 'Shared', description: 'Rendered by 2 to 4 components' },
  { id: 'single', label: 'Single use', description: 'Rendered by exactly one component' },
  { id: 'unused', label: 'Not rendered', description: 'No component renders it directly' },
];

export function clusterFor(usedByCount: number): ClusterId {
  if (usedByCount >= 5) return 'hub';
  if (usedByCount >= 2) return 'shared';
  if (usedByCount === 1) return 'single';
  return 'unused';
}

function edgeTargets(
  edges: readonly UsageEdge[],
  relation: UsageEdge['relation'],
  key: 'from' | 'to',
) {
  const other = key === 'from' ? 'to' : 'from';
  const map = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.relation !== relation || edge.from === edge.to) continue;
    const set = map.get(edge[key]) ?? new Set<string>();
    set.add(edge[other]);
    map.set(edge[key], set);
  }
  return map;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** One row per component, sorted by most-used first, then name and file. */
export function buildUsageRows(manifest: UsageManifest): UsageRow[] {
  const usedBy = edgeTargets(manifest.edges, 'renders', 'to');
  const renders = edgeTargets(manifest.edges, 'renders', 'from');
  const imports = edgeTargets(manifest.edges, 'imports', 'from');
  const dead = new Set((manifest.deadComponents ?? []).map((item) => item.id));
  const unusedByFile = new Map<string, string>();
  for (const item of manifest.unusedExports ?? []) {
    unusedByFile.set(`${item.file}\u0000${item.exportName}`, item.reason);
  }

  const siteCounts = new Map<string, number>();
  for (const site of manifest.usageSites ?? []) {
    siteCounts.set(site.target, (siteCounts.get(site.target) ?? 0) + 1);
  }

  const rows = manifest.nodes.map((node): UsageRow => {
    const users = [...(usedBy.get(node.id) ?? [])].sort(compare);
    const unusedExport = node.exportName
      ? unusedByFile.get(`${node.file}\u0000${node.exportName}`)
      : undefined;
    return {
      id: node.id,
      name: node.name,
      file: node.file,
      usedBy: users,
      renders: [...(renders.get(node.id) ?? [])].sort(compare),
      imports: [...(imports.get(node.id) ?? [])].sort(compare),
      transitiveUsers: manifest.usageMap?.[node.id]?.length ?? users.length,
      callSites: siteCounts.get(node.id) ?? 0,
      dead: dead.has(node.id),
      ...(unusedExport ? { unusedExport } : {}),
      cluster: clusterFor(users.length),
    };
  });

  return rows.sort(
    (a, b) =>
      b.usedBy.length - a.usedBy.length ||
      compare(a.name, b.name) ||
      compare(a.file, b.file) ||
      compare(a.id, b.id),
  );
}

/** Group rows into the fixed cluster order; empty clusters are kept so counts stay visible. */
export function buildClusters(rows: readonly UsageRow[]): UsageCluster[] {
  return CLUSTER_DEFS.map((def) => ({
    ...def,
    rows: rows.filter((row) => row.cluster === def.id),
  }));
}

export interface UsageTotals {
  components: number;
  dead: number;
  unusedExports: number;
  rendersEdges: number;
  importsEdges: number;
}

export function usageTotals(manifest: UsageManifest): UsageTotals {
  const count = (relation: UsageEdge['relation']) =>
    manifest.edges.filter((edge) => edge.relation === relation).length;
  return {
    components: manifest.nodes.length,
    dead: manifest.deadComponents?.length ?? 0,
    unusedExports: manifest.unusedExports?.length ?? 0,
    rendersEdges: count('renders'),
    importsEdges: count('imports'),
  };
}

export type UsageSort = 'users' | 'name';

/** Case-insensitive match on component name or file; an empty query keeps every row. */
export function filterRows<T extends { name: string; file: string }>(
  rows: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...rows];
  return rows.filter(
    (row) => row.name.toLowerCase().includes(needle) || row.file.toLowerCase().includes(needle),
  );
}

/** `users` sorts by direct then indirect users, most first; `name` sorts A to Z. */
export function sortRows(rows: readonly UsageRow[], sort: UsageSort): UsageRow[] {
  const byName = (a: UsageRow, b: UsageRow) =>
    compare(a.name.toLowerCase(), b.name.toLowerCase()) ||
    compare(a.file, b.file) ||
    compare(a.id, b.id);
  return [...rows].sort((a, b) =>
    sort === 'name'
      ? byName(a, b)
      : b.usedBy.length - a.usedBy.length || b.transitiveUsers - a.transitiveUsers || byName(a, b),
  );
}

/** Plain-language reason a component is reported as dead (inferred from static analysis). */
export const DEAD_REASON =
  'Exported but no import or render found from any entry point. Inferred from static analysis, so dynamic use is not seen.';

const UNUSED_REASONS: Readonly<Record<string, string>> = {
  unused: 'Exported but never imported anywhere in the project.',
  're-export': 'Only re-exported from another file; nothing imports it from there.',
  'barrel-file': 'Only re-exported from a barrel file; nothing imports it from there.',
};

export function unusedReasonText(reason: string): string {
  return UNUSED_REASONS[reason] ?? 'No import or render found from any entry point.';
}

export interface UnusedExportRow {
  key: string;
  /** Same as `exportName`; lets the shared search filter apply. */
  name: string;
  exportName: string;
  file: string;
  reason: string;
  /** Component id when the export maps to a scanned component. */
  componentId?: string;
}

export function buildUnusedExportRows(manifest: UsageManifest): UnusedExportRow[] {
  const byExport = new Map<string, string>();
  for (const node of manifest.nodes) {
    if (node.exportName) byExport.set(`${node.file}\u0000${node.exportName}`, node.id);
  }
  return (manifest.unusedExports ?? []).map((item) => {
    const componentId = byExport.get(`${item.file}\u0000${item.exportName}`);
    return {
      key: `${item.file}:${item.exportName}`,
      name: item.exportName,
      exportName: item.exportName,
      file: item.file,
      reason: unusedReasonText(item.reason),
      ...(componentId ? { componentId } : {}),
    };
  });
}

/** Rows shown per cluster before "Show more". */
export const CLUSTER_PAGE_SIZE = 20;

/** True when the dashboard URL is the usage page under the given base path. */
export function isUsagePath(pathname: string, basePath: string): boolean {
  const base = basePath.replace(/\/+$/, '');
  return pathname.replace(/\/+$/, '') === `${base}/usage`;
}

/** True when the dashboard URL is the diff page under the given base path. */
export function isDiffPath(pathname: string, basePath: string): boolean {
  const base = basePath.replace(/\/+$/, '');
  return pathname.replace(/\/+$/, '') === `${base}/diff`;
}

export interface UsageViewCounts {
  clusters: number;
  dead: number;
  exports: number;
}

/**
 * Tab counts for the usage panel. With no search they are the manifest totals;
 * with a search they count what the filtered lists show.
 */
export function usageViewCounts(
  query: string,
  totals: Pick<UsageTotals, 'components' | 'dead' | 'unusedExports'>,
  visible: readonly Pick<UsageRow, 'dead'>[],
  unusedExports: readonly unknown[],
): UsageViewCounts {
  if (query.trim() === '') {
    return {
      clusters: totals.components,
      dead: totals.dead,
      exports: totals.unusedExports,
    };
  }
  return {
    clusters: visible.length,
    dead: visible.filter((row) => row.dead).length,
    exports: unusedExports.length,
  };
}
