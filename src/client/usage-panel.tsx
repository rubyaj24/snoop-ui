import { useMemo, useState } from 'preact/hooks';
import { callSitesFor, type CallSite } from './component-usages.js';
import {
  buildClusters,
  buildUnusedExportRows,
  buildUsageRows,
  CLUSTER_PAGE_SIZE,
  DEAD_REASON,
  filterRows,
  sortRows,
  usageTotals,
  type UsageManifest,
  type UsageRow,
  type UsageSort,
} from './usage.js';

type View = 'clusters' | 'dead' | 'exports';

interface UsagePanelProps {
  manifest: UsageManifest | null;
  /** True while the first scan has not finished. */
  scanning?: boolean;
  /** Session editor URL template (`{file}`, `{line}`, `{col}`), when configured. */
  editor?: string | undefined;
  onSelect: (id: string) => void;
}

function editorHref(template: string | undefined, site: CallSite): string | null {
  return template
    ? template
        .replace('{file}', site.file)
        .replace('{line}', String(site.line))
        .replace('{col}', String(site.col))
    : null;
}

interface RowProps {
  row: UsageRow;
  manifest: UsageManifest;
  byId: ReadonlyMap<string, UsageRow>;
  editor: string | undefined;
  open: boolean;
  badge?: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
}

function NameList({ ids, byId }: { ids: readonly string[]; byId: ReadonlyMap<string, UsageRow> }) {
  return <>{ids.map((id) => byId.get(id)?.name ?? id).join(', ')}</>;
}

function UsageItem({ row, manifest, byId, editor, open, badge, onToggle, onSelect }: RowProps) {
  const sites = useMemo(
    () => (open ? callSitesFor(manifest.usageSites, manifest.nodes, row.id) : []),
    [open, manifest, row.id],
  );
  const panelId = `usage-details-${row.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  return (
    <li class="usage-row">
      <div class="usage-row-main">
        <button
          type="button"
          class="usage-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`${open ? 'Hide' : 'Show'} details for ${row.name}`}
          onClick={onToggle}
        >
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </button>
        <div class="usage-ident">
          <button type="button" class="link-button" onClick={() => onSelect(row.id)}>
            {row.name}
          </button>
          <span class="usage-file">{row.file}</span>
        </div>
        {badge && <span class="usage-badge">Inferred</span>}
        <dl class="usage-counts">
          <div title="Components that render it directly">
            <dt>Direct</dt>
            <dd>{row.usedBy.length}</dd>
          </div>
          <div title="Components that render it directly or through others">
            <dt>Indirect</dt>
            <dd>{Math.max(row.transitiveUsers - row.usedBy.length, 0)}</dd>
          </div>
          <div title="JSX places that render it">
            <dt>Call sites</dt>
            <dd>{row.callSites}</dd>
          </div>
        </dl>
      </div>
      {open && (
        <div class="usage-details" id={panelId}>
          {row.dead && <p class="usage-reason">{DEAD_REASON}</p>}
          <p>
            <strong>Rendered by:</strong>{' '}
            {row.usedBy.length > 0 ? <NameList ids={row.usedBy} byId={byId} /> : 'nothing'}
          </p>
          <p>
            <strong>Renders:</strong>{' '}
            {row.renders.length > 0 ? <NameList ids={row.renders} byId={byId} /> : 'nothing'}
          </p>
          <p>
            <strong>Imports:</strong>{' '}
            {row.imports.length > 0 ? <NameList ids={row.imports} byId={byId} /> : 'nothing'}
          </p>
          <p>
            <strong>Call sites:</strong>
            {sites.length === 0 && ' none found, it may be rendered dynamically'}
          </p>
          {sites.length > 0 && (
            <ul class="usage-sites">
              {sites.map((site) => {
                const href = editorHref(editor, site);
                return (
                  <li key={`${site.file}:${site.line}:${site.col}`}>
                    <span class="usage-file">
                      {site.file}:{site.line}
                    </span>
                    {site.fromName && <span class="usage-meta"> in {site.fromName}</span>}
                    {href && (
                      <>
                        {' '}
                        <a class="link-button" href={href} title="Open in editor">
                          Open in editor
                        </a>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

const VIEWS: readonly { id: View; label: string }[] = [
  { id: 'clusters', label: 'Clusters' },
  { id: 'dead', label: 'Dead components' },
  { id: 'exports', label: 'Unused exports' },
];

/** Read-only usage map: usage-frequency clusters, dead components, and unused exports. */
export function UsagePanel({ manifest, scanning, editor, onSelect }: UsagePanelProps) {
  const [view, setView] = useState<View>('clusters');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<UsageSort>('users');
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState<Readonly<Record<string, number>>>({});
  const rows = useMemo(() => (manifest ? buildUsageRows(manifest) : []), [manifest]);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const visible = useMemo(() => sortRows(filterRows(rows, query), sort), [rows, query, sort]);
  const clusters = useMemo(() => buildClusters(visible), [visible]);
  const unused = useMemo(
    () => (manifest ? filterRows(buildUnusedExportRows(manifest), query) : []),
    [manifest, query],
  );
  const totals = manifest ? usageTotals(manifest) : null;

  if (!manifest || !totals || (scanning && manifest.nodes.length === 0)) {
    return (
      <section class="usage-page" aria-label="Usage map" aria-busy="true">
        <header class="usage-header">
          <h1>Usage map</h1>
        </header>
        <p class="muted-note" role="status">
          Scanning the project. The usage map appears when the first scan finishes.
        </p>
      </section>
    );
  }
  if (manifest.nodes.length === 0) {
    return (
      <section class="usage-page" aria-label="Usage map">
        <header class="usage-header">
          <h1>Usage map</h1>
        </header>
        <p class="muted-note">
          No exported React components were found. Check the scan include patterns in
          snoop.config.ts.
        </p>
      </section>
    );
  }

  const toggle = (set: ReadonlySet<string>, key: string): Set<string> => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };
  const dead = visible.filter((row) => row.dead);
  const renderRow = (row: UsageRow, badge = false) => (
    <UsageItem
      key={row.id}
      row={row}
      manifest={manifest}
      byId={byId}
      editor={editor}
      open={openIds.has(row.id)}
      badge={badge}
      onToggle={() => setOpenIds(toggle(openIds, row.id))}
      onSelect={onSelect}
    />
  );
  const counts: Record<View, number> = {
    clusters: totals.components,
    dead: totals.dead,
    exports: totals.unusedExports,
  };

  return (
    <section class="usage-page" aria-label="Usage map">
      <header class="usage-header">
        <h1>Usage map</h1>
        <p class="usage-summary">
          {totals.components} components · {totals.rendersEdges} render edges ·{' '}
          {totals.importsEdges} import edges · {totals.dead} dead · {totals.unusedExports} unused
          exports
        </p>
      </header>

      <div class="usage-toolbar">
        <div class="segmented" role="group" aria-label="Usage view">
          {VIEWS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              class={view === id ? 'segmented-item is-active' : 'segmented-item'}
              onClick={() => setView(id)}
            >
              {label} ({counts[id]})
            </button>
          ))}
        </div>
        <input
          type="search"
          class="usage-search"
          placeholder="Search by name or file"
          aria-label="Search components"
          value={query}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        {view !== 'exports' && (
          <label class="usage-sort">
            Sort
            <select
              value={sort}
              onChange={(event) => setSort(event.currentTarget.value as UsageSort)}
            >
              <option value="users">Most used</option>
              <option value="name">Name</option>
            </select>
          </label>
        )}
      </div>

      {view === 'clusters' &&
        (visible.length === 0 ? (
          <p class="muted-note">No components match “{query}”.</p>
        ) : (
          clusters
            .filter((cluster) => cluster.rows.length > 0)
            .map((cluster) => {
              const isCollapsed = collapsed.has(cluster.id);
              const limit = shown[cluster.id] ?? CLUSTER_PAGE_SIZE;
              const bodyId = `usage-cluster-${cluster.id}`;
              return (
                <div key={cluster.id} class="usage-cluster">
                  <h2>
                    <button
                      type="button"
                      class="usage-cluster-toggle"
                      aria-expanded={!isCollapsed}
                      aria-controls={bodyId}
                      onClick={() => setCollapsed(toggle(collapsed, cluster.id))}
                    >
                      <span aria-hidden="true">{isCollapsed ? '▸' : '▾'}</span> {cluster.label}{' '}
                      <span class="usage-count">{cluster.rows.length}</span>
                    </button>
                  </h2>
                  <p class="usage-description">{cluster.description}</p>
                  {!isCollapsed && (
                    <div id={bodyId}>
                      <ul class="usage-list">
                        {cluster.rows.slice(0, limit).map((row) => renderRow(row))}
                      </ul>
                      {cluster.rows.length > limit && (
                        <button
                          type="button"
                          class="btn btn-ghost"
                          onClick={() =>
                            setShown({ ...shown, [cluster.id]: limit + CLUSTER_PAGE_SIZE })
                          }
                        >
                          Show more ({cluster.rows.length - limit} left)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
        ))}

      {view === 'dead' &&
        (dead.length === 0 ? (
          <p class="muted-note">
            {query ? `No dead components match “${query}”.` : 'No dead components found.'}
          </p>
        ) : (
          <>
            <p class="usage-description">{DEAD_REASON}</p>
            <ul class="usage-list">{dead.map((row) => renderRow(row, true))}</ul>
          </>
        ))}

      {view === 'exports' &&
        (unused.length === 0 ? (
          <p class="muted-note">
            {query ? `No unused exports match “${query}”.` : 'No unused exports found.'}
          </p>
        ) : (
          <ul class="usage-list">
            {unused.map((item) => (
              <li key={item.key} class="usage-row">
                <div class="usage-row-main">
                  <div class="usage-ident">
                    {item.componentId ? (
                      <button
                        type="button"
                        class="link-button"
                        onClick={() => onSelect(item.componentId as string)}
                      >
                        {item.exportName}
                      </button>
                    ) : (
                      <strong>{item.exportName}</strong>
                    )}
                    <span class="usage-file">{item.file}</span>
                  </div>
                  <span class="usage-badge">Inferred</span>
                </div>
                <p class="usage-meta usage-reason">{item.reason}</p>
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
