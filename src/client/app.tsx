import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  connectSocket,
  fetchManifest,
  fetchSession,
  fetchStatus,
  fetchStyles,
  fetchDiagnostics,
  requestRefresh,
  sendRelay,
  type ScanSnapshot,
  type ScanStatus,
  type SessionInfo,
} from './api.js';
import {
  filterNodes,
  indexManifest,
  computeDiagnosticCounts,
  type ComponentTreeItem,
  type ManifestIndex,
  type DiagnosticCounts,
} from './tree.js';
import { buildContainmentIndex, type ContainmentIndex } from '../scanner/containment.js';
import type { AgentMessage, ElementDetail, MeasuredElement } from '../runtime/protocol.js';
import type { ComponentNode, ScanError } from '../schema/manifest.js';
import {
  createStyleIndexer,
  type StyleProvenance,
  type StyleSource,
  type StyleSourceKind,
} from '../styles/provenance.js';
import type { StyleIndex } from '../schema/styles.js';
import type { DiagnosticsFile, Diagnostic } from '../schema/diagnostics.js';

type ConnectionState = 'connecting' | 'open' | 'closed';

const RECONNECT_DELAY = 1500;

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [fatal, setFatal] = useState<string | null>(null);
  const [transportError, setTransportError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [previewKey, setPreviewKey] = useState(0);
  const [agentConnected, setAgentConnected] = useState(false);
  const [inspectEnabled, setInspectEnabled] = useState(false);
  const [elements, setElements] = useState<MeasuredElement[]>([]);
  const [detail, setDetail] = useState<ElementDetail | null>(null);
  const [styles, setStyles] = useState<StyleIndex | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsFile | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [hoverSrc, setHoverSrc] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const containmentRef = useRef<ContainmentIndex | null>(null);
  const selectionRef = useRef<string[]>([]);

  const applySnapshot = useCallback((next: ScanSnapshot) => {
    setSnapshot((current) => {
      if (current && next.updatedAt < current.updatedAt) {
        return current;
      }

      return next;
    });
  }, []);

  const loadHttp = useCallback(async () => {
    const [manifest, status, diagnosticsResult] = await Promise.all([
      fetchManifest(),
      fetchStatus(),
      fetchDiagnostics(),
    ]);

    applySnapshot({
      status: status.status,
      manifest,
      diagnostics: diagnosticsResult,
      ...(status.stats ? { stats: status.stats } : {}),
      ...(status.error ? { error: status.error } : {}),
      updatedAt: status.updatedAt,
    });
  }, [applySnapshot]);

  const loadStyles = useCallback(async () => {
    try {
      setStyles(await fetchStyles());
      setStyleError(null);
    } catch (error) {
      setStyleError(errorMessage(error));
    }
  }, []);

  const loadDiagnostics = useCallback(async () => {
    try {
      setDiagnostics(await fetchDiagnostics());
      setDiagError(null);
    } catch (error) {
      setDiagError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap(): Promise<void> {
      try {
        const sessionInfo = await fetchSession();
        if (cancelled) {
          return;
        }

        setSession(sessionInfo);
        await Promise.all([loadHttp(), loadStyles(), loadDiagnostics()]);
      } catch (error) {
        if (!cancelled) {
          setFatal(errorMessage(error));
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [loadHttp, loadStyles]);

  const handleRelay = useCallback((message: AgentMessage) => {
    switch (message.kind) {
      case 'presence':
        setAgentConnected(message.connected);
        break;
      case 'ready':
        setAgentConnected(true);
        break;
      case 'elements':
        setAgentConnected(true);
        setElements(message.elements);
        break;
      case 'detail':
        setDetail(message.detail);
        break;
      case 'click': {
        const componentId = containmentRef.current?.resolve(message.src);
        if (componentId) {
          setSelectedId(componentId);
        }
        break;
      }
      case 'hover':
        setHoverSrc(message.src);
        break;
    }
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }

    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | null = null;

    function open(): void {
      setConnection('connecting');

      socket = connectSocket(session?.token ?? '', {
        onOpen() {
          setConnection('open');

          const current = socketRef.current;
          if (current && current.readyState === WebSocket.OPEN) {
            sendRelay(current, { kind: 'measure', enabled: true });
            sendRelay(current, { kind: 'select', srcs: selectionRef.current });
            sendRelay(current, { kind: 'sync' });
          }
        },
        onSnapshot(next) {
          applySnapshot(next);
          setConnection('open');

          if (next.status === 'ready') {
            void loadStyles();
            void loadDiagnostics();
          }
        },
        onRelay: handleRelay,
        onClose() {
          if (closed) {
            return;
          }

          setConnection('closed');
          retry = setTimeout(open, RECONNECT_DELAY);
        },
      });

      socket.addEventListener('error', () => {
        socket?.close();
      });

      socketRef.current = socket;
    }

    open();

    return () => {
      closed = true;

      if (retry) {
        clearTimeout(retry);
      }

      socket?.close();
      socketRef.current = null;
    };
  }, [session, applySnapshot, handleRelay]);

  const index = useMemo(() => (snapshot ? indexManifest(snapshot.manifest) : null), [snapshot]);
  const containment = useMemo(
    () => (snapshot ? buildContainmentIndex(snapshot.manifest) : null),
    [snapshot],
  );

  const diagnosticCounts = useMemo(
    () =>
      snapshot && diagnostics
        ? computeDiagnosticCounts(snapshot.manifest.nodes, diagnostics)
        : new Map(),
    [snapshot, diagnostics],
  );

  const styleIndexer = useMemo(() => (styles ? createStyleIndexer(styles) : null), [styles]);
  const provenance = useMemo<StyleProvenance>(
    () => (detail && styleIndexer ? styleIndexer.resolve(detail) : {}),
    [detail, styleIndexer],
  );

  useEffect(() => {
    containmentRef.current = containment;
  }, [containment]);

  useEffect(() => {
    if (!index) {
      return;
    }

    if (selectedId && index.byId.has(selectedId)) {
      return;
    }

    setSelectedId(index.nodes[0]?.id ?? null);
  }, [index, selectedId]);

  const toggleCollapsed = useCallback((id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }, []);

  const refresh = useCallback(() => {
    setTransportError(null);
    const socket = socketRef.current;

    if (socket && socket.readyState === WebSocket.OPEN) {
      requestRefresh(socket);
      return;
    }

    void loadHttp().catch((error: unknown) => {
      setTransportError(errorMessage(error));
    });
  }, [loadHttp]);

  const selected = selectedId ? (index?.byId.get(selectedId) ?? null) : null;
  const status = snapshot?.status ?? 'idle';
  const stats = snapshot?.stats;
  const errors = snapshot?.manifest.errors ?? [];
  const filtered = useMemo(() => (index ? filterNodes(index.nodes, query) : []), [index, query]);
  const selectedSources = useMemo(() => {
    if (!selected || !containment) {
      return [];
    }

    return elements
      .filter((element) => containment.contains(selected.id, element.src))
      .map((element) => element.src);
  }, [selected, containment, elements]);

  useEffect(() => {
    selectionRef.current = selectedSources;

    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    sendRelay(socket, { kind: 'select', srcs: selectedSources });
  }, [selectedSources]);

  const toggleInspect = useCallback(() => {
    const next = !inspectEnabled;
    setInspectEnabled(next);

    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendRelay(socket, { kind: 'inspect', enabled: next });
    }
  }, [inspectEnabled]);

  return (
    <div class="app">
      <header class="topbar">
        <Brand />

        <div class="topbar-actions">
          <div class="scan-meta">
            <span class={`status-pill is-${status}`} aria-live="polite">
              <span class="status-dot" aria-hidden="true" />
              {statusLabel(status)}
            </span>
            <span class="meta-text">
              {snapshot
                ? `${snapshot.manifest.nodes.length} components · ${snapshot.manifest.edges.length} edges`
                : 'Waiting for the first scan'}
            </span>
            {stats ? (
              <span class="meta-text">
                {stats.files} files · {stats.cachedFiles} cached
              </span>
            ) : null}
            {snapshot ? (
              <span class="meta-text meta-time">Updated {formatClock(snapshot.updatedAt)}</span>
            ) : null}
          </div>

          <span
            class={`live-indicator is-${connection}`}
            title={connectionLabel(connection)}
            aria-label={connectionLabel(connection)}
          >
            <span class="live-dot" aria-hidden="true" />
            {connection === 'open'
              ? 'Live'
              : connection === 'connecting'
                ? 'Connecting'
                : 'Offline'}
          </span>

          <span
            class={`live-indicator ${agentConnected ? 'is-open' : 'is-offline'}`}
            title={
              agentConnected
                ? 'The runtime agent is connected to the app'
                : 'The runtime agent is not connected to the app yet'
            }
          >
            <span class="live-dot" aria-hidden="true" />
            {agentConnected ? 'App connected' : 'No app'}
          </span>

          <button
            type="button"
            class={inspectEnabled ? 'button is-active' : 'button'}
            onClick={toggleInspect}
            disabled={!agentConnected}
            title="Click an element in the app to find its source"
          >
            <span class="inspect-icon" aria-hidden="true">
              ⌖
            </span>
            Inspect
          </button>

          <button
            type="button"
            class="button"
            onClick={refresh}
            disabled={!session}
            title="Rescan the project"
          >
            <span
              class={status === 'scanning' ? 'refresh-icon is-spinning' : 'refresh-icon'}
              aria-hidden="true"
            >
              ↻
            </span>
            Refresh
          </button>
        </div>
      </header>

      {fatal ? (
        <div class="fatal" role="alert">
          <p class="eyebrow">Dashboard unavailable</p>
          <h1>Cannot reach the Snoop server</h1>
          <p>{fatal}</p>
          <p class="fatal-hint">
            Start the Vite dev server with the Snoop plugin enabled, then reload this page.
          </p>
          <button
            type="button"
            class="button button-primary"
            onClick={() => window.location.reload()}
          >
            Reload dashboard
          </button>
        </div>
      ) : (
        <>
          {transportError ? (
            <div class="banner is-error" role="alert">
              <strong>Could not refresh</strong>
              <span>{transportError}</span>
              <button
                type="button"
                class="button button-quiet"
                onClick={() => setTransportError(null)}
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {snapshot?.error ? (
            <div class="banner is-error" role="alert">
              <strong>Scan failed</strong>
              <span>{snapshot.error}</span>
            </div>
          ) : null}

          {styleError ? (
            <div class="banner is-error" role="alert">
              <strong>Style index unavailable</strong>
              <span>{styleError}</span>
              <button type="button" class="button button-quiet" onClick={() => void loadStyles()}>
                Retry
              </button>
            </div>
          ) : null}

          <main class="workspace">
            <aside class="panel tree-panel" aria-label="Component tree">
              <div class="panel-head">
                <h2>Components</h2>
                <span class="count">{snapshot?.manifest.nodes.length ?? 0}</span>
              </div>

              <label class="search">
                <span class="visually-hidden">Filter components</span>
                <input
                  type="search"
                  value={query}
                  placeholder="Filter by name or file"
                  onInput={(event) => setQuery(event.currentTarget.value)}
                />
              </label>

              <div class="tree-scroll">
                {!snapshot ? (
                  <p class="muted-note">Scanning the project…</p>
                ) : index && index.nodes.length === 0 ? (
                  <div class="empty-note">
                    <strong>No components found</strong>
                    <p>
                      Snoop only lists exported components that return JSX. Check the{' '}
                      <code>include</code> and <code>exclude</code> patterns in{' '}
                      <code>snoop.config.ts</code>.
                    </p>
                  </div>
                ) : query.trim() ? (
                  <FlatTree
                    nodes={filtered}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    diagnosticCounts={diagnosticCounts}
                  />
                ) : index ? (
                  <Tree
                    items={index.roots}
                    selectedId={selectedId}
                    collapsed={collapsed}
                    onSelect={setSelectedId}
                    onToggle={toggleCollapsed}
                    diagnosticCounts={diagnosticCounts}
                  />
                ) : null}
              </div>

              {errors.length > 0 ? <Warnings errors={errors} /> : null}

              {styles && styles.errors.length > 0 ? (
                <Warnings errors={styles.errors} title="Style warnings" />
              ) : null}

              <div class="tree-foot">
                <span>
                  {stats
                    ? `${stats.parsedFiles} parsed · ${stats.cachedFiles} cached`
                    : 'Static scan'}
                </span>
                <span class="mono">manifest v{snapshot?.manifest.version ?? 1}</span>
              </div>
            </aside>

            <section class="panel preview-panel" aria-label="Application preview">
              <div class="panel-head">
                <h2>Preview</h2>
                <div class="preview-actions">
                  <code class="app-url">{session?.appUrl ?? '/'}</code>
                  <button
                    type="button"
                    class="button button-quiet"
                    onClick={() => setPreviewKey((key) => key + 1)}
                  >
                    Reload
                  </button>
                  <a
                    class="button button-quiet"
                    href={session?.appUrl ?? '/'}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open tab
                  </a>
                </div>
              </div>

              <div class="preview-frame">
                <iframe key={previewKey} src={session?.appUrl ?? '/'} title="Application preview" />
              </div>

              <p class="preview-note">
                The preview is the running app. Select a component to inspect the facts from the
                last static scan.
              </p>
            </section>

            <aside class="panel detail-panel" aria-label="Component detail">
              <DetailPanel
                node={selected}
                index={index}
                containment={containment}
                elements={elements}
                detail={detail}
                provenance={provenance}
                styleIndex={styles}
                agentConnected={agentConnected}
                hoverSrc={hoverSrc}
                editor={session?.editor}
                onSelect={setSelectedId}
              />
            </aside>

            <aside class="panel issues-panel" aria-label="Issues">
              <IssuesPanel diagnostics={diagnostics} diagError={diagError} />
            </aside>
          </main>
        </>
      )}
    </div>
  );
}

function Brand() {
  return (
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">
        S
      </span>
      <span class="brand-copy">
        <strong>Snoop</strong>
        <span>React component inspector</span>
      </span>
    </div>
  );
}

interface TreeProps {
  items: ComponentTreeItem[];
  selectedId: string | null;
  collapsed: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
}

function Tree({ items, selectedId, collapsed, onSelect, onToggle, diagnosticCounts }: TreeProps) {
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
      />

      {hasChildren && !isCollapsed ? (
        <ul role="group">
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
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

interface FlatTreeProps {
  nodes: ComponentNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  diagnosticCounts: Map<string, DiagnosticCounts>;
}

function FlatTree({ nodes, selectedId, onSelect, diagnosticCounts }: FlatTreeProps) {
  if (nodes.length === 0) {
    return <p class="muted-note">No components match that filter.</p>;
  }

  return (
    <ul class="tree" role="tree" aria-label="Filtered components">
      {nodes.map((node) => (
        <li key={node.id}>
          <NodeRow
            node={node}
            depth={0}
            hasChildren={false}
            isCollapsed={false}
            isSelected={selectedId === node.id}
            onSelect={onSelect}
            onToggle={() => undefined}
            diagnosticCounts={diagnosticCounts}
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
}: NodeRowProps) {
  const counts = diagnosticCounts.get(node.id) ?? { total: 0, errors: 0, warnings: 0, infos: 0 };
  const hasIssues = counts.total > 0;

  return (
    <div
      class={isSelected ? 'tree-row is-selected' : 'tree-row'}
      style={{ paddingLeft: `${6 + depth * 14}px` }}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !isCollapsed : undefined}
    >
      <button
        type="button"
        class={hasChildren ? 'tree-toggle' : 'tree-toggle is-empty'}
        onClick={() => onToggle(node.id)}
        disabled={!hasChildren}
        aria-label={
          hasChildren ? (isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`) : undefined
        }
        tabIndex={-1}
      >
        {hasChildren ? (
          <span class={isCollapsed ? 'chevron is-collapsed' : 'chevron'} aria-hidden="true">
            ▸
          </span>
        ) : null}
      </button>

      <button type="button" class="tree-select" onClick={() => onSelect(node.id)}>
        <span class="component-glyph" aria-hidden="true">
          {'</>'}
        </span>
        <span class="tree-name">{node.name}</span>
        <span class="tree-file">{fileName(node.file)}</span>
        <span class={`tree-issue-badge ${hasIssues ? 'has-issues' : 'no-issues'}`}>
          <span class="issue-dot" aria-hidden="true" />
          <span class="issue-count">{counts.total}</span>
        </span>
      </button>
    </div>
  );
}

interface DetailPanelProps {
  node: ComponentNode | null;
  index: ManifestIndex | null;
  containment: ContainmentIndex | null;
  elements: MeasuredElement[];
  detail: ElementDetail | null;
  provenance: StyleProvenance;
  styleIndex: StyleIndex | null;
  agentConnected: boolean;
  hoverSrc: string | null;
  editor?: string;
  onSelect: (id: string) => void;
}

const STYLE_KIND_LABELS: Record<StyleSourceKind, string> = {
  inline: 'inline',
  stylesheet: 'css',
  'css-module': 'module',
  tailwind: 'tailwind',
  unknown: 'unknown',
};

const HIGHLIGHTED_STYLE_PROPERTIES = [
  'display',
  'position',
  'width',
  'height',
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'line-height',
  'border-radius',
  'box-shadow',
  'opacity',
];

function DetailPanel({
  node,
  index,
  containment,
  elements,
  detail,
  provenance,
  styleIndex,
  agentConnected,
  hoverSrc,
  editor,
  onSelect,
}: DetailPanelProps) {
  if (!node) {
    return (
      <>
        <div class="panel-head">
          <h2>Detail</h2>
        </div>
        <div class="detail-empty">
          <p>Select a component to inspect its source facts.</p>
        </div>
      </>
    );
  }

  const renders = index?.renders.get(node.id) ?? [];
  const renderedBy = index?.renderedBy.get(node.id) ?? [];
  const location = node.loc
    ? `${node.file}:${node.loc.start.line}:${node.loc.start.col}`
    : node.file;
  const measured = containment
    ? elements.filter((element) => containment.contains(node.id, element.src))
    : [];
  const editorHref = buildEditorHref(editor, node);
  const styleEntries = detail
    ? HIGHLIGHTED_STYLE_PROPERTIES.filter((property) => detail.style[property]).map(
        (property) => [property, detail.style[property] ?? ''] as const,
      )
    : [];

  return (
    <>
      <div class="panel-head">
        <h2>Detail</h2>
        <div class="detail-head-actions">
          {detail ? <span class="chip chip-tag">{detail.tag}</span> : null}
          {editorHref ? (
            <a class="button button-quiet" href={editorHref} target="_blank" rel="noreferrer">
              Open source
            </a>
          ) : null}
          <span class="chip">component</span>
        </div>
      </div>

      <div class="detail-scroll">
        <div class="detail-title">
          <span class="detail-glyph" aria-hidden="true">
            {'</>'}
          </span>
          <div>
            <h3>{node.name}</h3>
            <p class="mono file-path">{location}</p>
          </div>
        </div>

        <dl class="meta-grid">
          <div>
            <dt>Export</dt>
            <dd class="mono">{node.exportName ?? 'default'}</dd>
          </div>
          <div>
            <dt>Node ID</dt>
            <dd class="mono break-all">{node.id}</dd>
          </div>
        </dl>

        <section class="detail-section">
          <h4>
            Geometry <span class="count">{measured.length}</span>
          </h4>

          {!agentConnected ? (
            <p class="muted-note">
              The runtime agent is not connected. Open the app in the preview to measure it.
            </p>
          ) : measured.length === 0 ? (
            <p class="muted-note">Not rendered on the current route.</p>
          ) : (
            <ul class="geometry">
              {measured.slice(0, 8).map((element) => (
                <li key={element.src} class={hoverSrc === element.src ? 'is-hovered' : undefined}>
                  <span class="geometry-tag mono">{element.tag}</span>
                  <span class="mono">
                    {Math.round(element.rect.width)} × {Math.round(element.rect.height)}
                  </span>
                  <span class="mono geometry-position">
                    {Math.round(element.rect.x)}, {Math.round(element.rect.y)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {measured.length > 8 ? (
            <p class="muted-note">+{measured.length - 8} more elements.</p>
          ) : null}
        </section>

        {styleEntries.length > 0 ? (
          <section class="detail-section">
            <h4>
              Computed style
              {styleIndex?.tailwind ? <span class="source-kind is-tailwind">tailwind</span> : null}
            </h4>
            {detail ? <p class="mono selected-source">{detail.src}</p> : null}
            <div class="table-wrap">
              <table class="style-table">
                <thead>
                  <tr>
                    <th scope="col">Property</th>
                    <th scope="col">Value</th>
                    <th scope="col">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {styleEntries.map(([property, value]) => (
                    <tr key={property}>
                      <td class="mono">{property}</td>
                      <td class="mono type-cell">{value}</td>
                      <SourceCell source={provenance[property]} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <section class="detail-section">
          <h4>
            Props <span class="count">{node.props.length}</span>
          </h4>

          {node.props.length === 0 ? (
            <p class="muted-note">No documented props.</p>
          ) : (
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Required</th>
                  </tr>
                </thead>
                <tbody>
                  {node.props.map((prop) => (
                    <tr key={prop.name}>
                      <td class="mono">{prop.name}</td>
                      <td class="mono type-cell">{prop.type ?? 'unknown'}</td>
                      <td>{prop.required ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {node.props.some((prop) => prop.defaultValue !== undefined) ? (
            <ul class="defaults">
              {node.props
                .filter((prop) => prop.defaultValue !== undefined)
                .map((prop) => (
                  <li key={prop.name}>
                    <span class="mono">{prop.name}</span>
                    <span class="mono">= {prop.defaultValue}</span>
                  </li>
                ))}
            </ul>
          ) : null}
        </section>

        <RelatedList title="Renders" nodes={renders} onSelect={onSelect} />
        <RelatedList title="Rendered by" nodes={renderedBy} onSelect={onSelect} />
      </div>
    </>
  );
}

function IssuesPanel({
  diagnostics,
  diagError,
}: {
  diagnostics: DiagnosticsFile | null;
  diagError: string | null;
}) {
  if (!diagnostics && !diagError) {
    return (
      <div class="panel-empty">
        <p class="muted-note">No issues found.</p>
      </div>
    );
  }

  if (diagError) {
    return (
      <div class="panel-empty">
        <div class="banner is-error" role="alert">
          <strong>Issues unavailable</strong>
          <span>{diagError}</span>
        </div>
      </div>
    );
  }

  if (!diagnostics) {
    return (
      <div class="panel-empty">
        <p class="muted-note">No issues found.</p>
      </div>
    );
  }

  const items = diagnostics.diagnostics;
  const bySeverity = {
    error: items.filter((d: Diagnostic) => d.severity === 'error'),
    warning: items.filter((d: Diagnostic) => d.severity === 'warning'),
    info: items.filter((d: Diagnostic) => d.severity === 'info'),
  };

  const total = items.length;

  return (
    <div class="issues-panel">
      <div class="panel-head">
        <h2>Issues</h2>
        <div class="issues-summary">
          {bySeverity.error.length > 0 && (
            <span class="severity-badge is-error">{bySeverity.error.length} errors</span>
          )}
          {bySeverity.warning.length > 0 && (
            <span class="severity-badge is-warning">{bySeverity.warning.length} warnings</span>
          )}
          {bySeverity.info.length > 0 && (
            <span class="severity-badge is-info">{bySeverity.info.length} info</span>
          )}
        </div>
      </div>

      <div class="issues-list">
        {total === 0 ? (
          <p class="muted-note">No issues found.</p>
        ) : (
          <ul>
            {(['error', 'warning', 'info'] as const).flatMap(
              (severity: 'error' | 'warning' | 'info') =>
                bySeverity[severity].map((diag: Diagnostic) => (
                  <li key={diag.fingerprint} class={`issue is-${severity}`}>
                    <div class="issue-head">
                      <span class="issue-code">{diag.code}</span>
                      <span class="issue-severity">{severity}</span>
                    </div>
                    <p class="issue-message">{diag.message}</p>
                    <div class="issue-meta">
                      <code class="mono issue-file">{diag.file}</code>
                      <span class="mono issue-range">
                        {diag.range.start.line}:{diag.range.start.col}–{diag.range.end.line}:
                        {diag.range.end.col}
                      </span>
                      <span class="issue-confidence">{diag.confidence}</span>
                    </div>
                    {diag.fix ? (
                      <div class="issue-fix">
                        <strong>Suggested fix:</strong>
                        <code class="mono">{diag.fix.text}</code>
                      </div>
                    ) : null}
                  </li>
                )),
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

function SourceCell({ source }: { source: StyleSource | undefined }) {
  if (!source) {
    return (
      <td class="source-cell">
        <span class="muted-note">—</span>
      </td>
    );
  }

  const location = source.file
    ? `${fileName(source.file)}${source.line ? `:${source.line}` : ''}`
    : 'unknown';
  const title = source.file
    ? `${source.file}${source.line ? `:${source.line}` : ''}${source.col ? `:${source.col}` : ''}`
    : undefined;

  return (
    <td class="source-cell">
      <span class="source-badges">
        <span class={`source-kind is-${source.kind}`}>{STYLE_KIND_LABELS[source.kind]}</span>
        <span class={`source-confidence is-${source.confidence.toLowerCase()}`}>
          {source.confidence === 'EXTRACTED' ? 'exact' : 'inferred'}
        </span>
      </span>
      <span class="mono source-location" title={title}>
        {location}
      </span>
      {source.selector && source.selector !== 'style' ? (
        <code class="source-selector" title={source.selector}>
          {source.selector}
        </code>
      ) : null}
      {source.atRules?.length ? (
        <span class="source-atrules" title={source.atRules.join(' ')}>
          {source.atRules[source.atRules.length - 1]}
        </span>
      ) : null}
      {source.candidates ? <span class="source-note">{source.candidates} matches</span> : null}
    </td>
  );
}

interface RelatedListProps {
  title: string;
  nodes: ComponentNode[];
  onSelect: (id: string) => void;
}

function RelatedList({ title, nodes, onSelect }: RelatedListProps) {
  return (
    <section class="detail-section">
      <h4>
        {title} <span class="count">{nodes.length}</span>
      </h4>

      {nodes.length === 0 ? (
        <p class="muted-note">None.</p>
      ) : (
        <ul class="related">
          {nodes.map((node) => (
            <li key={node.id}>
              <button type="button" class="related-chip" onClick={() => onSelect(node.id)}>
                <span aria-hidden="true">{'</>'}</span>
                {node.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Warnings({ errors, title = 'Scan warnings' }: { errors: ScanError[]; title?: string }) {
  return (
    <details class="warnings">
      <summary>
        <span>{title}</span>
        <span class="badge">{errors.length}</span>
      </summary>
      <ul>
        {errors.map((error, position) => (
          <li key={`${error.file}:${error.code}:${position}`}>
            <div class="warning-head">
              <code>{error.code}</code>
              <span class="mono">{error.file}</span>
            </div>
            <p>{error.message}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function statusLabel(status: ScanStatus): string {
  switch (status) {
    case 'scanning':
      return 'Scanning';
    case 'ready':
      return 'Up to date';
    case 'error':
      return 'Scan failed';
    default:
      return 'Waiting';
  }
}

function connectionLabel(connection: ConnectionState): string {
  switch (connection) {
    case 'open':
      return 'Live updates connected';
    case 'connecting':
      return 'Connecting to live updates';
    default:
      return 'Live updates offline; retrying';
  }
}

function formatClock(value: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function buildEditorHref(template: string | undefined, node: ComponentNode): string | undefined {
  if (!template || !node.loc) {
    return undefined;
  }

  return template
    .replaceAll('{file}', encodeURI(node.file))
    .replaceAll('{line}', String(node.loc.start.line))
    .replaceAll('{col}', String(node.loc.start.col));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
