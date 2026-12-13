import { useMemo, useState } from 'preact/hooks';
import {
  buildClusters,
  buildUsageRows,
  usageTotals,
  type UsageManifest,
  type UsageRow,
} from './usage.js';

type View = 'clusters' | 'dead' | 'exports';

interface UsagePanelProps {
  manifest: UsageManifest | null;
  onSelect: (id: string) => void;
}

function names(ids: readonly string[], byId: ReadonlyMap<string, UsageRow>): string {
  return ids.map((id) => byId.get(id)?.name ?? id).join(', ');
}

/** Read-only usage map: usage-frequency clusters, dead components, and unused exports. */
export function UsagePanel({ manifest, onSelect }: UsagePanelProps) {
  const [view, setView] = useState<View>('clusters');
  const rows = useMemo(() => (manifest ? buildUsageRows(manifest) : []), [manifest]);
  const clusters = useMemo(() => buildClusters(rows), [rows]);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const totals = manifest ? usageTotals(manifest) : null;

  if (!manifest || !totals) {
    return <section class="usage-page muted-note">Scanning the project…</section>;
  }

  const dead = rows.filter((row) => row.dead);
  const renderRow = (row: UsageRow) => (
    <li key={row.id} class="usage-row">
      <button type="button" class="link-button" onClick={() => onSelect(row.id)}>
        {row.name}
      </button>
      <span class="usage-file">{row.file}</span>
      <span class="usage-meta">
        {row.usedBy.length > 0 ? `Rendered by ${names(row.usedBy, byId)}` : 'Not rendered'}
        {row.renders.length > 0 && ` · renders ${names(row.renders, byId)}`}
        {row.imports.length > 0 && ` · imports ${names(row.imports, byId)}`}
        {row.transitiveUsers > row.usedBy.length && ` · ${row.transitiveUsers} indirect users`}
      </span>
    </li>
  );

  return (
    <section class="usage-page" aria-label="Usage map">
      <header class="usage-header">
        <h1>Usage map</h1>
        <p class="usage-summary">
          {totals.components} components · {totals.rendersEdges} render edges ·{' '}
          {totals.importsEdges} import edges · {totals.dead} dead · {totals.unusedExports} unused
          exports
        </p>
        <div class="usage-tabs" role="tablist">
          {(
            [
              ['clusters', 'Clusters'],
              ['dead', `Dead components (${totals.dead})`],
              ['exports', `Unused exports (${totals.unusedExports})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              class={view === id ? 'btn is-active' : 'btn btn-ghost'}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {view === 'clusters' &&
        clusters.map((cluster) => (
          <div key={cluster.id} class="usage-cluster">
            <h2>
              {cluster.label} <span class="usage-count">{cluster.rows.length}</span>
            </h2>
            <p class="usage-description">{cluster.description}</p>
            {cluster.rows.length > 0 && <ul class="usage-list">{cluster.rows.map(renderRow)}</ul>}
          </div>
        ))}

      {view === 'dead' &&
        (dead.length === 0 ? (
          <p class="muted-note">No dead components found.</p>
        ) : (
          <ul class="usage-list">{dead.map(renderRow)}</ul>
        ))}

      {view === 'exports' &&
        (manifest.unusedExports && manifest.unusedExports.length > 0 ? (
          <ul class="usage-list">
            {manifest.unusedExports.map((item) => (
              <li key={`${item.file}:${item.exportName}`} class="usage-row">
                <strong>{item.exportName}</strong>
                <span class="usage-file">{item.file}</span>
                <span class="usage-meta">{item.reason}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted-note">No unused exports found.</p>
        ))}
    </section>
  );
}
