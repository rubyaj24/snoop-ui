import { useState } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { ScanSnapshot, SessionInfo } from './api.js';
import type { ComponentTreeItem, DiagnosticCounts, ManifestIndex } from './tree.js';
import { Icons } from './icons.js';
import {
  STATUS_FILTERS,
  filterByStatus,
  routeStatus,
  type StatusFilter,
} from './explorer-filters.js';
import type { RouteResult, ViewMode } from './types.js';
import { isActiveRoute } from './component-usages.js';
import { explorerListState } from './stuck.js';

type ExplorerMode = 'application' | 'components';

export interface ExplorerProps {
  session: SessionInfo | null;
  snapshot: ScanSnapshot | null;
  index: ManifestIndex | null;
  filtered: ComponentNode[];
  query: string;
  setQuery(value: string): void;
  refresh(): void;
  selectedId: string | null;
  selectComponent(id: string): void;
  collapsed: ReadonlySet<string>;
  toggleCollapsed(id: string): void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
  deadIds: ReadonlySet<string>;
  limitedIds: ReadonlySet<string>;
  discoveredRoutes: readonly string[];
  routeResults: ReadonlyMap<string, RouteResult>;
  currentRoute: string | undefined;
  viewMode: ViewMode;
  setViewMode(mode: ViewMode): void;
  navigateIframe(url: string): void;
}

export function Explorer({
  session,
  snapshot,
  index,
  filtered,
  query,
  setQuery,
  refresh,
  selectedId,
  selectComponent,
  collapsed,
  toggleCollapsed,
  diagnosticCounts,
  deadIds,
  limitedIds,
  discoveredRoutes,
  routeResults,
  currentRoute,
  viewMode,
  setViewMode,
  navigateIframe,
}: ExplorerProps) {
  const [mode, setMode] = useState<ExplorerMode>('components');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const listState = explorerListState(
    snapshot !== null,
    snapshot?.status ?? 'idle',
    index?.nodes.length ?? 0,
  );
  const searching = query.trim() !== '';
  const statusFiltered = statusFilter !== 'all';
  const visible = filterByStatus(filtered, statusFilter, diagnosticCounts, deadIds);

  const openRoute = (route: string) => {
    if (!session) return;
    setViewMode('inspector');
    navigateIframe(new URL(route, session.appUrl).href);
  };

  return (
    <aside class="explorer" aria-label="Explorer">
      <div class="explorer-heading">
        <div class="segmented" role="group" aria-label="Explorer mode">
          {(['application', 'components'] as const).map((id) => (
            <button
              key={id}
              type="button"
              class={mode === id ? 'segmented-item is-active' : 'segmented-item'}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
            >
              {id === 'application' ? 'Application' : 'Components'}
            </button>
          ))}
        </div>
        <button
          type="button"
          class="btn-ghost-icon"
          onClick={refresh}
          disabled={!session}
          title="Rescan the project"
          aria-label="Rescan the project"
        >
          {Icons.scan}
        </button>
      </div>

      {mode === 'application' ? (
        <section class="explorer-section" aria-label="Application routes">
          {discoveredRoutes.length === 0 ? (
            <div class="muted-note">
              No routes yet. Run a route sweep from the diagnostics drawer to list the pages Snoop
              can reach.
            </div>
          ) : (
            <ul class="tree route-list">
              {discoveredRoutes.map((route) => {
                const status = routeStatus(route, routeResults);
                const active = isActiveRoute(viewMode, route, currentRoute);
                return (
                  <li key={route} role="none">
                    <button
                      type="button"
                      class={
                        active
                          ? 'tree-item-select route-item is-selected'
                          : 'tree-item-select route-item'
                      }
                      onClick={() => openRoute(route)}
                    >
                      <span class="tree-item-text">{route}</span>
                      <span class="tree-item-status">
                        <span
                          class={status.hasIssues ? 'status-dot has-issues' : 'status-dot'}
                          aria-hidden="true"
                        />
                        {status.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : (
        <>
          <label class="explorer-search">
            {Icons.search}
            <input
              type="search"
              class="search-input"
              placeholder="Find component…"
              aria-label="Find component"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
            <span class="kbd" aria-hidden="true">
              ⌘ K
            </span>
          </label>

          <div class="segmented" role="group" aria-label="Status filter">
            {STATUS_FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                class={statusFilter === id ? 'segmented-item is-active' : 'segmented-item'}
                aria-pressed={statusFilter === id}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <section class="explorer-section" aria-label="Components">
            {listState === 'scanning' ? (
              <div class="muted-note" role="status">
                Scanning the project…
              </div>
            ) : listState === 'empty' ? (
              <div class="empty-note">
                <strong>No components found</strong>
                <p>
                  Snoop only lists exported components that return JSX. Check the{' '}
                  <code>include</code> and <code>exclude</code> patterns in{' '}
                  <code>snoop.config.ts</code>.
                </p>
              </div>
            ) : searching || statusFiltered ? (
              <FlatTree
                nodes={visible}
                selectedId={selectedId}
                onSelect={selectComponent}
                diagnosticCounts={diagnosticCounts}
                deadIds={deadIds}
                limitedIds={limitedIds}
              />
            ) : (
              <Tree
                items={index!.roots}
                selectedId={selectedId}
                collapsed={collapsed}
                onSelect={selectComponent}
                onToggle={toggleCollapsed}
                diagnosticCounts={diagnosticCounts}
                deadIds={deadIds}
                limitedIds={limitedIds}
              />
            )}
          </section>
        </>
      )}
    </aside>
  );
}

// Tree components ------------------------------------------------------------
interface TreeProps {
  items: ComponentTreeItem[];
  selectedId: string | null;
  collapsed: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
  deadIds: ReadonlySet<string>;
  limitedIds: ReadonlySet<string>;
}

function Tree({
  items,
  selectedId,
  collapsed,
  onSelect,
  onToggle,
  diagnosticCounts,
  deadIds,
  limitedIds,
}: TreeProps) {
  return (
    <ul class="tree" role="tree">
      {items.map((item) => (
        <TreeBranch
          key={item.node.id}
          item={item}
          depth={0}
          selectedId={selectedId}
          collapsed={collapsed}
          onSelect={onSelect}
          onToggle={onToggle}
          diagnosticCounts={diagnosticCounts}
          deadIds={deadIds}
          limitedIds={limitedIds}
        />
      ))}
    </ul>
  );
}

interface TreeBranchProps extends Omit<TreeProps, 'items'> {
  item: ComponentTreeItem;
  depth: number;
}

function TreeBranch({
  item,
  depth,
  selectedId,
  collapsed,
  onSelect,
  onToggle,
  diagnosticCounts,
  deadIds,
  limitedIds,
}: TreeBranchProps) {
  const hasChildren = item.children.length > 0;
  const isCollapsed = collapsed.has(item.node.id);
  return (
    <li role="none">
      <NodeRow
        node={item.node}
        depth={depth}
        hasChildren={hasChildren}
        isCollapsed={isCollapsed}
        isSelected={selectedId === item.node.id}
        onSelect={onSelect}
        onToggle={onToggle}
        diagnosticCounts={diagnosticCounts}
        deadIds={deadIds}
        limitedIds={limitedIds}
      />
      {hasChildren && !isCollapsed && (
        <ul class="tree" role="group">
          {item.children.map((child) => (
            <TreeBranch
              key={child.node.id}
              item={child}
              depth={depth + 1}
              selectedId={selectedId}
              collapsed={collapsed}
              onSelect={onSelect}
              onToggle={onToggle}
              diagnosticCounts={diagnosticCounts}
              deadIds={deadIds}
              limitedIds={limitedIds}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

interface FlatTreeProps {
  nodes: ComponentNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
  deadIds: ReadonlySet<string>;
  limitedIds: ReadonlySet<string>;
}

function FlatTree({
  nodes,
  selectedId,
  onSelect,
  diagnosticCounts,
  deadIds,
  limitedIds,
}: FlatTreeProps) {
  if (!nodes.length) return <p class="muted-note">No components match that filter.</p>;
  return (
    <ul class="tree" role="tree" aria-label="Filtered components">
      {nodes.map((node) => (
        <li key={node.id} role="none">
          <NodeRow
            node={node}
            depth={0}
            hasChildren={false}
            isCollapsed={false}
            isSelected={selectedId === node.id}
            onSelect={onSelect}
            onToggle={() => {}}
            diagnosticCounts={diagnosticCounts}
            deadIds={deadIds}
            limitedIds={limitedIds}
          />
        </li>
      ))}
    </ul>
  );
}

interface NodeRowProps {
  node: ComponentNode;
  depth: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
  deadIds: ReadonlySet<string>;
  limitedIds: ReadonlySet<string>;
}

function NodeRow({
  node,
  depth,
  hasChildren,
  isCollapsed,
  isSelected,
  onSelect,
  onToggle,
  diagnosticCounts,
  deadIds,
  limitedIds,
}: NodeRowProps) {
  const total = diagnosticCounts.get(node.id)?.total ?? 0;
  const isDead = deadIds.has(node.id);
  return (
    <div
      class={isSelected ? 'tree-item is-selected' : 'tree-item'}
      style={{ paddingLeft: `${depth * 16}px` }}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !isCollapsed : undefined}
    >
      <button
        type="button"
        class={isCollapsed ? 'tree-toggle is-collapsed' : 'tree-toggle'}
        onClick={() => onToggle(node.id)}
        disabled={!hasChildren}
        aria-label={
          hasChildren ? (isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`) : undefined
        }
        tabIndex={-1}
      >
        {Icons.down}
      </button>
      <button type="button" class="tree-item-select" onClick={() => onSelect(node.id)}>
        <span class={isDead ? 'tree-item-icon is-dead' : 'tree-item-icon'}>
          {hasChildren ? Icons.layers : Icons.box}
        </span>
        <span class="tree-item-text" title={node.name}>
          {node.name}
        </span>
        {limitedIds.has(node.id) && (
          <span
            class="tree-item-limited"
            role="img"
            aria-label="Cannot be isolated"
            title="Cannot be isolated in Canvas"
          >
            ⚠
          </span>
        )}
        <span
          class="tree-item-status"
          title={
            isDead
              ? 'Exported but not rendered from any entry point (inferred)'
              : total > 0
                ? `${total} ${total === 1 ? 'issue' : 'issues'}`
                : 'No issues'
          }
        >
          {isDead ? (
            <>
              <span class="status-dot is-dead" aria-hidden="true" />
              <span class="tree-item-dead">Dead</span>
            </>
          ) : (
            <>
              <span class={total > 0 ? 'status-dot has-issues' : 'status-dot'} aria-hidden="true" />
              {total > 0 ? (
                <span aria-label={`${total} ${total === 1 ? 'issue' : 'issues'}`}>{total}</span>
              ) : (
                <span class="visually-hidden">No issues</span>
              )}
            </>
          )}
        </span>
      </button>
    </div>
  );
}
