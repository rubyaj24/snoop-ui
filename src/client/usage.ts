/**
 * Pure helpers for the `/ui/usage` panel. They read the manifest's `renders`
 * and `imports` edges, `usageMap`, `deadComponents`, and `unusedExports`, and
 * derive usage frequency and clusters on the client. Types are structural so the
 * helpers do not depend on the schema module.
 */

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
