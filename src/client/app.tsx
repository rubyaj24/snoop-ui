import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  connectSocket,
  fetchManifest,
  fetchSession,
  fetchStatus,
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
  type DiagnosticCounts,
} from './tree.js';
import { buildContainmentIndex, type ContainmentIndex } from '../scanner/containment.js';
import type { AgentMessage, ElementDetail, MeasuredElement } from '../runtime/protocol.js';
import type { ComponentNode } from '../schema/manifest.js';
import type { DiagnosticsFile } from '../schema/diagnostics.js';

type ConnectionState = 'connecting' | 'open' | 'closed';

const RECONNECT_DELAY = 1500;

// SVG Icons (from Figma)
const Icons = {
  plus: (
    <svg viewBox="0 0 18 18" fill="none" class="icon">
      <path d="M9 1V17M1 9H17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 16 16" fill="none" class="icon">
      <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M11 11L15 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  down: (
    <svg viewBox="0 0 14 14" fill="none" class="icon">
      <path
        d="M4 5L7 8L10 5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 18 18" fill="none" class="icon">
      <path
        d="M3 12L9 5L15 12M3 12L9 19L15 12M9 5V19"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  box: (
    <svg viewBox="0 0 18 18" fill="none" class="icon">
      <rect x="3" y="3" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 9H15M9 3V15" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  box2: (
    <svg viewBox="0 0 18 18" fill="none" class="icon">
      <rect x="3" y="3" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  grid: (
    <svg viewBox="0 0 18 18" fill="none" class="icon">
      <rect x="3" y="3" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="10" y="3" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3" y="10" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <rect x="10" y="10" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  noIssues: (
    <svg viewBox="0 0 5 5" fill="currentColor" class="icon">
      <circle cx="2.5" cy="2.5" r="2.5" />
    </svg>
  ),
  issuesDetected: (
    <svg viewBox="0 0 5 5" fill="#b43255" class="icon">
      <circle cx="2.5" cy="2.5" r="2.5" />
    </svg>
  ),
  defaultMarker: (
    <svg viewBox="0 0 4 4" fill="#a98bff" class="icon">
      <circle cx="2" cy="2" r="2" />
    </svg>
  ),
  enabled: (
    <svg viewBox="0 0 5 5" fill="#a98bff" class="icon">
      <circle cx="2.5" cy="2.5" r="2.5" />
    </svg>
  ),
  monitor: (
    <svg viewBox="0 0 16 16" fill="none" class="icon">
      <rect x="2" y="3" width="12" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="5" y="12" width="6" height="2" rx="1" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  connected: (
    <svg viewBox="0 0 6 6" fill="#4ade80" class="icon">
      <circle cx="3" cy="3" r="3" />
    </svg>
  ),
};

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [fatal, setFatal] = useState<string | null>(null);
  const [transportError, setTransportError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [agentConnected, setAgentConnected] = useState(false);
  const [inspectEnabled, setInspectEnabled] = useState(false);
  const [elements, setElements] = useState<MeasuredElement[]>([]);
  const [_detail, setDetail] = useState<ElementDetail | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsFile | null>(null);
  const [_hoverSrc, setHoverSrc] = useState<string | null>(null);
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

  const loadDiagnostics = useCallback(async () => {
    try {
      setDiagnostics(await fetchDiagnostics());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap(): Promise<void> {
      try {
        const sessionInfo = await fetchSession();
        if (cancelled) return;
        setSession(sessionInfo);
        await loadHttp();
      } catch (error) {
        if (!cancelled) setFatal(errorMessage(error));
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [loadHttp]);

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
        if (componentId) setSelectedId(componentId);
        break;
      }
      case 'hover':
        setHoverSrc(message.src);
        break;
    }
  }, []);

  useEffect(() => {
    if (!session) return;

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
            void loadDiagnostics();
          }
        },
        onRelay: handleRelay,
        onClose() {
          if (closed) return;
          setConnection('closed');
          retry = setTimeout(open, RECONNECT_DELAY);
        },
      });
      socket?.addEventListener('error', () => socket?.close());
      socketRef.current = socket;
    }

    open();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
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

  useEffect(() => {
    containmentRef.current = containment;
  }, [containment]);

  useEffect(() => {
    if (!index) return;
    if (selectedId && index.byId.has(selectedId)) return;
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
    void loadHttp().catch((error: unknown) => setTransportError(errorMessage(error)));
  }, [loadHttp]);

  const selected = selectedId ? (index?.byId.get(selectedId) ?? null) : null;
  const status = snapshot?.status ?? 'idle';
  const stats = snapshot?.stats;
  const filtered = useMemo(() => (index ? filterNodes(index.nodes, query) : []), [index, query]);
  const selectedSources = useMemo(() => {
    if (!selected || !containment) return [];
    return elements.filter((el) => containment.contains(selected.id, el.src)).map((el) => el.src);
  }, [selected, containment, elements]);

  useEffect(() => {
    selectionRef.current = selectedSources;
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendRelay(socket, { kind: 'select', srcs: selectedSources });
    }
  }, [selectedSources]);

  const toggleInspect = useCallback(() => {
    const next = !inspectEnabled;
    setInspectEnabled(next);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN)
      sendRelay(socket, { kind: 'inspect', enabled: next });
  }, [inspectEnabled]);

  return (
    <div class="app-layout">
      <header class="topbar">
        <div class="brand">
          <div class="brand-wordmark">
            <span class="snoop">Snoop</span>
            <span class="ui">UI</span>
          </div>
        </div>

        <div class="topbar-actions">
          <div class="scan-meta">
            <span class={`status-badge`}>{statusLabel(status)}</span>
            <span class="meta-text">
              {snapshot
                ? `${snapshot.manifest.nodes.length} components · ${snapshot.manifest.edges.length} edges`
                : 'Waiting for the first scan'}
            </span>
            {stats && (
              <span class="meta-text">
                {stats.files} files · {stats.cachedFiles} cached
              </span>
            )}
          </div>

          <span class={`live-indicator is-${connection}`} title={connectionLabel(connection)}>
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
            class={inspectEnabled ? 'btn is-active' : 'btn'}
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
            class="btn"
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
          <button type="button" class="btn" onClick={() => window.location.reload()}>
            Reload dashboard
          </button>
        </div>
      ) : (
        <>
          {transportError && (
            <div class="banner is-error" role="alert">
              <strong>Could not refresh</strong>
              <span>{transportError}</span>
              <button type="button" class="btn btn-ghost" onClick={() => setTransportError(null)}>
                Dismiss
              </button>
            </div>
          )}
          {snapshot?.error && (
            <div class="banner is-error" role="alert">
              <strong>Scan failed</strong>
              <span>{snapshot.error}</span>
            </div>
          )}

          <main class="workbench">
            {/* Explorer Sidebar (232px) */}
            <aside class="explorer" aria-label="Component explorer">
              <nav class="explorer-nav">
                <div class="explorer-heading">
                  <span class="explorer-title">Explorer</span>
                  {Icons.plus}
                </div>

                <div class="explorer-search">
                  <span class="search-icon-wrapper">{Icons.search}</span>
                  <input
                    type="search"
                    class="search-input"
                    placeholder="Find component…"
                    value={query}
                    onInput={(e) => setQuery(e.currentTarget.value)}
                  />
                  <span class="meta-text">⌘ K</span>
                </div>

                <div class="component-tree">
                  <span class="tree-section-title">COMPONENTS</span>

                  {!snapshot ? (
                    <div class="muted-note" style={{ padding: '8px 12px' }}>
                      Scanning the project…
                    </div>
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
                  ) : (
                    <Tree
                      items={index!.roots}
                      selectedId={selectedId}
                      collapsed={collapsed}
                      onSelect={setSelectedId}
                      onToggle={toggleCollapsed}
                      diagnosticCounts={diagnosticCounts}
                    />
                  )}

                  <div class="foundation-card">
                    <span class="foundation-token">--space-4</span>
                    <span class="foundation-usage">Used 41× · 16 px</span>
                    <span class="foundation-conflict">12 hardcoded near-matches</span>
                  </div>
                  <div class="foundation-links">
                    <span>Colors</span>
                    <span>Typography</span>
                  </div>

                  <div class="usage-tip">
                    <span class="usage-label">COMPONENT USAGE</span>
                    <span class="usage-value">Used in 6 places</span>
                    <span class="usage-link">View usage map →</span>
                  </div>
                </div>
              </nav>
            </aside>

            {/* Preview Workspace (flex) */}
            <div class="preview-workspace">
              <div class="selection-header">
                <div class="selection-identity">
                  <div class="selection-title-row">
                    <span class="selection-title">Card</span>
                    <span class="badge badge-accent">Component</span>
                  </div>
                  <span class="selection-path">src/components/ui/card.tsx · Used in 6 places</span>
                </div>
                <div class="selection-actions">
                  <button class="btn" onClick={() => {}}>
                    Open in editor
                  </button>
                </div>
              </div>

              <div class="preview-toolbar">
                <div class="toolbar-tabs">
                  <button class="toolbar-tab toolbar-tab-active">Preview</button>
                  <button class="toolbar-tab">Source</button>
                </div>
                <div class="toolbar-controls">
                  <div class="toggle-group">
                    {Icons.enabled}
                    <span>Box model</span>
                  </div>
                  <div class="toggle-group">
                    {Icons.enabled}
                    <span>Skeleton</span>
                  </div>
                  <div class="viewport-selector">
                    {Icons.monitor}
                    <span>Desktop</span>
                  </div>
                  <span class="zoom-display">100%</span>
                </div>
              </div>

              <div class="live-canvas">
                <div class="canvas-grid" />

                <div
                  class="canvas-preview"
                  style={{ left: '172px', top: '176px', width: '480px', height: '260px' }}
                >
                  <div class="canvas-eyebrow">
                    {Icons.box2}
                    <span>BUILT TO COMPOSE</span>
                  </div>
                  <h3
                    style={{
                      fontSize: '24px',
                      fontWeight: 600,
                      lineHeight: '32px',
                      color: 'var(--text-primary)',
                      margin: '0 0 16px',
                    }}
                  >
                    Build something great.
                  </h3>
                  <p
                    style={{
                      fontSize: '16px',
                      lineHeight: '26px',
                      color: 'var(--text-secondary)',
                      margin: '0 0 24px',
                      maxWidth: '416px',
                    }}
                  >
                    A flexible surface for your content. Start with a solid foundation and make it
                    your own.
                  </p>
                  <div style={{ display: 'flex', gap: '14px' }}>
                    <button class="btn">Get started</button>
                    <button class="btn btn-secondary">Documentation</button>
                  </div>
                </div>

                <div
                  class="measurement-box"
                  style={{ left: '148px', top: '152px', width: '528px', height: '308px' }}
                />
                <div
                  class="measurement-highlight"
                  style={{ left: '172px', top: '176px', width: '480px', height: '32px' }}
                />
                <div
                  class="measurement-highlight"
                  style={{ left: '172px', top: '208px', width: '32px', height: '196px' }}
                />
                <div
                  class="measurement-highlight"
                  style={{ left: '620px', top: '208px', width: '32px', height: '196px' }}
                />
                <div
                  class="measurement-highlight"
                  style={{ left: '172px', top: '404px', width: '480px', height: '32px' }}
                />
                <span class="measurement-label" style={{ left: '379px', top: '183px' }}>
                  padding 32
                </span>
                <span class="measurement-label" style={{ left: '572px', top: '127px' }}>
                  margin 24
                </span>
                <div
                  class="hardcoded-highlight"
                  style={{ left: '392px', top: '364px', width: '14px', height: '40px' }}
                />
                <span class="hardcoded-label" style={{ left: '381px', top: '342px' }}>
                  gap 14
                </span>
                <span class="measurement-label-accent" style={{ left: '172px', top: '105px' }}>
                  Card / Default
                </span>
                <div
                  class="badge badge-error"
                  style={{
                    position: 'absolute',
                    left: '572px',
                    top: '104px',
                    width: '80px',
                    height: '24px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <span style={{ fontSize: '12px', fontWeight: 500 }}>2 issues</span>
                </div>

                <div class="issue-banner" style={{ left: '60px', top: '472px', width: '704px' }}>
                  <span class="issue-title">01 Hardcoded spacing on .card footer</span>
                  <span class="issue-detail">
                    14 px → --space-4 (16 px) · card.module.css:16 · Affects 6 places
                  </span>
                </div>

                <div
                  class="skeleton-panel"
                  style={{ left: '24px', top: '560px', width: '776px', height: '120px' }}
                >
                  <div class="skeleton-explanation">
                    <span class="skeleton-title">Skeleton</span>
                    <div class="skeleton-desc">
                      <p style={{ margin: 0, lineHeight: '18px' }}>Structure without styling.</p>
                      <p style={{ margin: 0, lineHeight: '18px' }}>.card · 4 child elements</p>
                    </div>
                  </div>
                  <div class="skeleton-diagram">
                    <div class="skeleton-row">header · label</div>
                    <div class="skeleton-row">h3 · title + p · description</div>
                    <div class="skeleton-row skeleton-row-error">footer · 2 buttons · gap 14</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Inspector Sidebar (384px) */}
            <aside class="inspector" aria-label="Component inspector">
              <div class="inspector-heading">
                <span class="inspector-title">Inspector</span>
                <span class="inspector-subtitle">.card · CSS module · Used in 6 places</span>
              </div>

              <div class="tabs tabs-dark">
                <button class="tab tab-dark-inactive">Props</button>
                <button class="tab tab-dark-active">Styles</button>
                <button class="tab tab-dark-inactive">Issues · 2</button>
              </div>

              <div class="style-declarations">
                <div class="style-declaration">
                  <div class="decl-header">
                    <span class="decl-label">Padding</span>
                    <span class="decl-value">32 px</span>
                  </div>
                  <span class="decl-token">Token · --space-8</span>
                  <div class="decl-provenance">
                    <span class="decl-source">from .card in</span>
                    <span class="decl-file">card.module.css:12</span>
                  </div>
                  <span class="decl-affects">affects 6 places</span>
                </div>

                <div class="style-declaration style-declaration-error">
                  <div class="decl-header">
                    <span class="decl-label">01 · Gap</span>
                    <span class="decl-value">14 px</span>
                  </div>
                  <span class="decl-token" style={{ color: 'var(--status-error)' }}>
                    Hardcoded · expected --space-4 (16 px)
                  </span>
                  <div class="decl-provenance">
                    <span class="decl-source">from .card footer in</span>
                    <span class="decl-file">card.module.css:16</span>
                  </div>
                  <span class="decl-affects">affects 6 places</span>
                  <span class="decl-near-match">Near-match: 2 px away from the spacing token.</span>
                </div>

                <div class="style-declaration">
                  <div class="decl-header">
                    <span class="decl-label">02 · Radius</span>
                    <span class="decl-value">16 px</span>
                  </div>
                  <span class="decl-token">Hardcoded · matches --radius-lg</span>
                  <div class="decl-provenance">
                    <span class="decl-source">from .card in</span>
                    <span class="decl-file">card.module.css:14</span>
                  </div>
                  <span class="decl-affects">affects 6 places</span>
                </div>
              </div>

              <div class="inspector-actions">
                <button class="btn inspector-action">Apply to source</button>
              </div>

              <div class="mvp-notice">
                <span>MVP · Changes stay in this preview.</span>
                <span>Apply to source is planned for v1.</span>
                <span>Figma inspection · Later</span>
              </div>
            </aside>
          </main>

          <footer class="status-bar">
            <div class="status-left">
              <div class="connection-indicator">
                {Icons.connected}
                <span>Connected to localhost:3000</span>
              </div>
              <span class="tech-stack">React · TypeScript</span>
            </div>
            <div class="status-right">
              <span class="version-info">Synced just now</span>
              <span class="version-info">Snoop UI v0.1.0</span>
            </div>
          </footer>
        </>
      )}
    </div>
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Tree components (simplified for new layout)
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
      {hasChildren && !isCollapsed && (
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
      )}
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
  if (!nodes.length)
    return (
      <p class="muted-note" style={{ padding: '8px 12px' }}>
        No components match that filter.
      </p>
    );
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
            onToggle={() => {}}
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
      class={isSelected ? 'tree-item tree-item-active' : 'tree-item'}
      style={{ paddingLeft: `${12 + depth * 14}px` }}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !isCollapsed : undefined}
    >
      <button
        type="button"
        class={hasChildren ? 'tree-item-icon' : 'tree-item-icon'}
        onClick={() => onToggle(node.id)}
        disabled={!hasChildren}
        aria-label={
          hasChildren ? (isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`) : undefined
        }
        tabIndex={-1}
      >
        {hasChildren ? Icons.down : null}
      </button>
      <button type="button" class="tree-item-select" onClick={() => onSelect(node.id)}>
        <span class="tree-item-icon">{Icons.box2}</span>
        <span class="tree-item-text">{node.name}</span>
        <span class="tree-item-badge">
          {Icons[hasIssues ? 'issuesDetected' : 'noIssues']}
          <span class={hasIssues ? 'issue-count-error' : 'issue-count'}>{counts.total}</span>
        </span>
      </button>
    </div>
  );
}
