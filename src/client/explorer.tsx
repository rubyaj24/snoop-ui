import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { ScanSnapshot, SessionInfo } from './api.js';
import type { TokenCategory, TokenStat } from './insights.js';
import type { ComponentTreeItem, DiagnosticCounts, ManifestIndex } from './tree.js';
import { Icons } from './icons.js';
import type { ViewMode } from './types.js';

export interface ExplorerProps {
  session: SessionInfo | null;
  snapshot: ScanSnapshot | null;
  index: ManifestIndex | null;
  filtered: ComponentNode[];
  query: string;
  setQuery(value: string): void;
  refresh(): void;
  selectedId: string | null;
  selected: ComponentNode | null;
  selectComponent(id: string): void;
  collapsed: ReadonlySet<string>;
  toggleCollapsed(id: string): void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
  deadIds: ReadonlySet<string>;
  foundationToken: TokenStat | undefined;
  tokenList: TokenStat[];
  tokenFilter: TokenCategory | null;
  setTokenFilter: Dispatch<StateUpdater<TokenCategory | null>>;
  usageLabel: string;
  parents: readonly ComponentNode[];
  isCurrentlyRendered: boolean;
  viewMode: ViewMode;
  currentRoute: string;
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
  selected,
  selectComponent,
  collapsed,
  toggleCollapsed,
  diagnosticCounts,
  deadIds,
  foundationToken,
  tokenList,
  tokenFilter,
  setTokenFilter,
  usageLabel,
  parents,
  isCurrentlyRendered,
  viewMode,
  currentRoute,
}: ExplorerProps) {
  return (
    <aside class="explorer" aria-label="Component explorer">
      <div class="explorer-heading">
        <span class="explorer-title">Components</span>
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

      <section class="explorer-section" aria-label="Components">
        <span class="section-title">Components</span>
        {!snapshot ? (
          <div class="muted-note">Scanning the project…</div>
        ) : index && index.nodes.length === 0 ? (
          <div class="empty-note">
            <strong>No components found</strong>
            <p>
              Snoop only lists exported components that return JSX. Check the <code>include</code>{' '}
              and <code>exclude</code> patterns in <code>snoop.config.ts</code>.
            </p>
          </div>
        ) : query.trim() ? (
          <FlatTree
            nodes={filtered}
            selectedId={selectedId}
            onSelect={selectComponent}
            diagnosticCounts={diagnosticCounts}
            deadIds={deadIds}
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
          />
        )}
      </section>

      <section class="explorer-section" aria-label="Foundations">
        <span class="section-title">Foundations</span>
        {foundationToken ? (
          <div class="foundation-card">
            <span class="foundation-token">{foundationToken.name}</span>
            <span class="foundation-usage">
              {foundationToken.value}
              {foundationToken.references > 0 &&
                ` · ${foundationToken.references} CSS ${foundationToken.references === 1 ? 'reference' : 'references'}`}
            </span>
            {foundationToken.hardcoded > 0 && (
              <span class="foundation-conflict">
                {foundationToken.hardcoded} hardcoded{' '}
                {foundationToken.hardcoded === 1 ? 'match' : 'matches'}
              </span>
            )}
          </div>
        ) : (
          <div class="muted-note">
            {tokenList.length === 0 ? 'No design tokens found.' : 'No tokens in this group.'}
          </div>
        )}
        <div class="foundation-links">
          {(['colors', 'typography'] as const).map((category) => (
            <button
              key={category}
              type="button"
              class={tokenFilter === category ? 'link-button is-active' : 'link-button'}
              aria-pressed={tokenFilter === category}
              onClick={() => setTokenFilter(tokenFilter === category ? null : category)}
            >
              {category === 'colors' ? 'Colors' : 'Typography'}
            </button>
          ))}
        </div>
      </section>

      <div class="usage-tip">
        <span class="usage-label">Component usage</span>
        <span class="usage-value">{selected ? usageLabel : 'No component selected'}</span>
        <span class="usage-link">
          {parents.length > 0
            ? `Rendered by ${parents.map((parent) => parent.name).join(', ')}`
            : selected
              ? 'Not rendered by another component'
              : ''}
        </span>
        {selected && (
          <div class="usage-runtime">
            {isCurrentlyRendered ? (
              <>
                <span class="runtime-badge live">
                  ● {viewMode === 'canvas' ? 'Rendered in canvas' : 'Live on this page'}
                </span>
                {viewMode === 'inspector' && <span class="usage-route">({currentRoute})</span>}
              </>
            ) : (
              <span class="runtime-badge not-live">○ Not rendered</span>
            )}
          </div>
        )}
      </div>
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
}

function Tree({
  items,
  selectedId,
  collapsed,
  onSelect,
  onToggle,
  diagnosticCounts,
  deadIds,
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
}

function FlatTree({ nodes, selectedId, onSelect, diagnosticCounts, deadIds }: FlatTreeProps) {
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
        <span class="tree-item-text">{node.name}</span>
        <span class="tree-item-status">
          {isDead ? (
            <>
              <span class="status-dot is-dead" aria-hidden="true" />
              <span class="tree-item-dead">Dead</span>
            </>
          ) : (
            <>
              <span class={total > 0 ? 'status-dot has-issues' : 'status-dot'} aria-hidden="true" />
              {total > 0 ? `${total} ${total === 1 ? 'issue' : 'issues'}` : 'Clear'}
            </>
          )}
        </span>
      </button>
    </div>
  );
}
