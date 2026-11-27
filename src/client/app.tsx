import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  connectSocket,
  fetchManifest,
  fetchSession,
  fetchStatus,
  fetchDiagnostics,
  fetchStyles,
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
  diagnosticBelongsTo,
  type ComponentTreeItem,
  type DiagnosticCounts,
} from './tree.js';
import {
  buildStyleCards,
  diagnosticTitle,
  formatLocation,
  skeletonRows,
  sourceLabel,
  tokenCategory,
  tokenStats,
  type StyleCard,
  type TokenCategory,
} from './insights.js';
import { buildContainmentIndex, type ContainmentIndex } from '../scanner/containment.js';
import { createStyleIndexer } from '../styles/provenance.js';
import type { AgentMessage, ElementDetail, MeasuredElement } from '../runtime/protocol.js';
import type { ComponentNode } from '../schema/manifest.js';
import type { Diagnostic, DiagnosticsFile } from '../schema/diagnostics.js';
import type { StyleIndex } from '../schema/styles.js';

type ConnectionState = 'connecting' | 'open' | 'closed';
type InspectorTab = 'props' | 'styles' | 'issues';

const EMPTY_DIAGNOSTICS: readonly Diagnostic[] = [];
const MAX_STYLE_CARDS = 12;

const RECONNECT_DELAY = 1500;

const Icons = {
  plus: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path d="M9 3V15M3 9H15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  down: (
    <svg viewBox="0 0 14 14" fill="none" class="icon" aria-hidden="true">
      <path
        d="M3.5 5.5L7 9L10.5 5.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M9 2.5L15.5 6L9 9.5L2.5 6L9 2.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M2.5 9L9 12.5L15.5 9M2.5 12L9 15.5L15.5 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  box: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M9 2L15 5.25V12.75L9 16L3 12.75V5.25L9 2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M3 5.25L9 8.5L15 5.25M9 8.5V16" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  monitor: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <rect x="2" y="3" width="12" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 13.5H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path d="M10 4L6 8L10 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  forward: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  refresh: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path d="M8 3C10.2 3 12 4.8 12 7C12 8.2 11.2 9.2 10 9.7V14M8 3L4 6L4 3.5M8 21C5.8 21 4 19.2 4 17C4 15.8 4.8 14.8 6 14.3V9M8 21L12 18L12 19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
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
  const [isolated, setIsolated] = useState(false);
  const [elements, setElements] = useState<MeasuredElement[]>([]);
  const [detail, setDetail] = useState<ElementDetail | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsFile | null>(null);
  const [styles, setStyles] = useState<StyleIndex | null>(null);
  const [focusSrc, setFocusSrc] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('styles');
  const [showBoxModel, setShowBoxModel] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [tokenFilter, setTokenFilter] = useState<TokenCategory | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const containmentRef = useRef<ContainmentIndex | null>(null);
  const selectionRef = useRef<string[]>([]);
  const inspectRef = useRef(false);
  const lastSelectKey = useRef<string | null>(null);
  const isolateRef = useRef(false);
  // Set by a tree click so the next `select` also recentres the preview.
  const pendingReveal = useRef(false);

  // Iframe navigation
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const [iframeHistory, setIframeHistory] = useState<string[]>([]);
  const [iframeHistoryIndex, setIframeHistoryIndex] = useState<number>(-1);

  const navigateIframe = useCallback((url: string) => {
    const iframe = iframeRef.current;
    if (iframe && url) {
      iframe.src = url;
      // Update history
      if (url !== iframeHistory[iframeHistoryIndex]) {
        const newHistory = iframeHistory.slice(0, iframeHistoryIndex + 1);
        newHistory.push(url);
        setIframeHistory(newHistory);
        setIframeHistoryIndex(newHistory.length - 1);
      }
      setIframeUrl(url);
    }
  }, [iframeHistory, iframeHistoryIndex]);

  const goBack = useCallback(() => {
    if (iframeHistoryIndex > 0) {
      const newIndex = iframeHistoryIndex - 1;
      const url = iframeHistory[newIndex];
      setIframeHistoryIndex(newIndex);
      setIframeUrl(url);
      const iframe = iframeRef.current;
      if (iframe) iframe.src = url;
    }
  }, [iframeHistory, iframeHistoryIndex]);

  const goForward = useCallback(() => {
    if (iframeHistoryIndex < iframeHistory.length - 1) {
      const newIndex = iframeHistoryIndex + 1;
      const url = iframeHistory[newIndex];
      setIframeHistoryIndex(newIndex);
      setIframeUrl(url);
      const iframe = iframeRef.current;
      if (iframe) iframe.src = url;
    }
  }, [iframeHistory, iframeHistoryIndex]);

  const refreshIframe = useCallback(() => {
    const iframe = iframeRef.current;
    if (iframe && iframe.src) {
      iframe.src = iframe.src;
    }
  }, []);

  const handleIframeLoad = useCallback(() => {
    const iframe = iframeRef.current;
    if (iframe) {
      try {
        const url = iframe.contentWindow?.location.href;
        if (url && url !== iframeUrl) {
          setIframeUrl(url);
          // Update history if this is a new navigation
          if (iframeHistory[iframeHistoryIndex] !== url) {
            const newHistory = iframeHistory.slice(0, iframeHistoryIndex + 1);
            newHistory.push(url);
            setIframeHistory(newHistory);
            setIframeHistoryIndex(newHistory.length - 1);
          }
        }
      } catch {
        // Cross-origin, can't read URL
      }
    }
  }, [iframeUrl, iframeHistory, iframeHistoryIndex]);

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
      case 'ready': {
        // An agent just connected (or reloaded). It starts with measuring and
        // inspecting off, so bring it up to date. Do not send `sync` here: the
        // agent answers `sync` with `ready`, which would loop.
        setAgentConnected(true);
        const socket = socketRef.current;
        if (socket && socket.readyState === WebSocket.OPEN) {
          sendRelay(socket, { kind: 'measure', enabled: true });
          sendRelay(socket, { kind: 'inspect', enabled: inspectRef.current });
          sendRelay(socket, { kind: 'isolate', enabled: isolateRef.current });
          sendRelay(socket, { kind: 'select', srcs: selectionRef.current });
        }
        break;
      }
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
          setFocusSrc(message.src);
        }
        break;
      }
      case 'hover':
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

  const selectComponent = useCallback(
    (id: string) => {
      const hadFocus = focusSrc !== null;
      setFocusSrc(null);

      if (id === selectedId && !hadFocus) {
        // Nothing in the selection changes, so ask the agent to recentre directly.
        const socket = socketRef.current;
        if (socket && socket.readyState === WebSocket.OPEN && selectionRef.current.length > 0) {
          sendRelay(socket, { kind: 'select', srcs: selectionRef.current, reveal: true });
        }
        return;
      }

      pendingReveal.current = true;
      setSelectedId(id);
    },
    [selectedId, focusSrc],
  );

  // The style index is not part of the socket snapshot, so refetch it after
  // every scan.
  const scanStamp = snapshot?.updatedAt;
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    fetchStyles()
      .then((next) => {
        if (!cancelled) setStyles(next);
      })
      .catch(() => {
        // The dashboard still works without provenance.
      });
    return () => {
      cancelled = true;
    };
  }, [session, scanStamp]);

  const selectedSources = useMemo(() => {
    if (!selected || !containment) return [];
    return elements.filter((el) => containment.contains(selected.id, el.src)).map((el) => el.src);
  }, [selected, containment, elements]);

  // The agent describes the first source it is given, so put the element the
  // user clicked first.
  const selectionSrcs = useMemo(() => {
    // Instances of one component share a source, so send each source once.
    const unique = [...new Set(selectedSources)];
    return focusSrc && unique.includes(focusSrc)
      ? [focusSrc, ...unique.filter((src) => src !== focusSrc)]
      : unique;
  }, [focusSrc, selectedSources]);

  useEffect(() => {
    selectionRef.current = selectionSrcs;
    const reveal = pendingReveal.current;
    pendingReveal.current = false;
    // The overlay mutates the page, which triggers a re-measure and a new
    // `elements` message. Only talk to the agent when the selection changed.
    const key = selectionSrcs.join('\n');
    if (key === lastSelectKey.current) return;
    lastSelectKey.current = key;
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendRelay(socket, {
        kind: 'select',
        srcs: selectionSrcs,
        ...(reveal ? { reveal: true } : {}),
      });
    }
  }, [selectionSrcs]);

  const toggleInspect = useCallback(() => {
    const next = !inspectEnabled;
    inspectRef.current = next;
    setInspectEnabled(next);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN)
      sendRelay(socket, { kind: 'inspect', enabled: next });
  }, [inspectEnabled]);

  const toggleIsolated = useCallback(() => {
    const next = !isolated;
    isolateRef.current = next;
    setIsolated(next);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN)
      sendRelay(socket, { kind: 'isolate', enabled: next });
  }, [isolated]);

  const allDiagnostics =
    diagnostics?.diagnostics ?? snapshot?.diagnostics.diagnostics ?? EMPTY_DIAGNOSTICS;
  const selectedDiagnostics = useMemo(
    () => (selected ? allDiagnostics.filter((d) => diagnosticBelongsTo(selected, d)) : []),
    [selected, allDiagnostics],
  );
  const indexer = useMemo(() => (styles ? createStyleIndexer(styles) : null), [styles]);
  // Ignore element details that belong to a component that is no longer selected.
  const activeDetail =
    detail && selected && containment?.contains(selected.id, detail.src) ? detail : null;
  const styleCards = useMemo(
    () =>
      activeDetail && indexer
        ? buildStyleCards(activeDetail, indexer.resolve(activeDetail), styles, allDiagnostics)
        : [],
    [activeDetail, indexer, styles, allDiagnostics],
  );
  const tokens = styles?.tokens ?? snapshot?.manifest.tokens ?? {};
  const tokenList = useMemo(
    () => tokenStats(tokens, styles, allDiagnostics),
    [tokens, styles, allDiagnostics],
  );
  const foundationToken = tokenList.find((t) => !tokenFilter || tokenCategory(t) === tokenFilter);
  const skeleton = useMemo(
    () => skeletonRows(selectedSources, elements),
    [selectedSources, elements],
  );

  const parents = selected ? (index?.renderedBy.get(selected.id) ?? []) : [];
  const usageCount = parents.length;
  const usageLabel = `Used in ${usageCount} ${usageCount === 1 ? 'place' : 'places'}`;

  // Check if component is currently rendered in the iframe
  const isCurrentlyRendered = selected
    ? elements.some((el) => el.src.startsWith(selected.loc?.file ?? ''))
    : false;

  // Get the current iframe route/page
  const currentRoute = useMemo(() => {
    try {
      const iframe = iframeRef.current;
      if (iframe?.contentWindow?.location) {
        const url = new URL(iframe.contentWindow.location.href);
        return url.pathname + url.search;
      }
    } catch {
      // Cross-origin or not loaded
    }
    return 'unknown';
  }, [elements.length]); // Recompute when elements change
  const issueTotal = allDiagnostics.length;
  const selectedIssues = selectedDiagnostics.length;
  const primaryIssue = selectedDiagnostics[0];
  const selectedLine = selected?.loc?.start.line;
  const editorHref =
    selected && session?.editor
      ? session.editor
          .replace('{file}', selected.file)
          .replace('{line}', String(selectedLine ?? 1))
          .replace('{col}', String(selected.loc?.start.col ?? 1))
      : null;
  const sourceKinds = [...new Set(styleCards.map((card) => sourceLabel(card.source)))];
  const host = window.location.host;

  return (
    <div class="app-layout">
      <header class="topbar">
        <div class="brand">
          <div class="brand-wordmark">
            <span class="snoop">Snoop</span>
            <span class="ui">UI</span>
          </div>
          <span class="brand-divider" aria-hidden="true" />
          <div class="brand-path">
            <span class="brand-project">{host}</span>
            <span class="brand-separator">/</span>
            <span class="brand-route">{session?.basePath ?? '/ui'}</span>
          </div>
        </div>

        <div class="topbar-actions">
          <span class="mvp-tag">MVP · Preview only</span>
          <span class="workspace-summary">
            {snapshot
              ? `${snapshot.manifest.nodes.length} components · ${issueTotal} ${issueTotal === 1 ? 'issue' : 'issues'}`
              : 'Waiting for the first scan'}
          </span>
          <a
            class="btn btn-secondary"
            href={session?.appUrl ?? '/'}
            target="_blank"
            rel="noreferrer"
          >
            Open app
          </a>
        </div>
      </header>

      {fatal ? (
        <div class="fatal" role="alert">
          <p class="eyebrow">Dashboard unavailable</p>
          <h1>Cannot reach the Snoop server</h1>
          <p>{fatal}</p>
          <p>Start the Vite dev server with the Snoop plugin enabled, then reload this page.</p>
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
            <aside class="explorer" aria-label="Component explorer">
              <div class="explorer-heading">
                <span class="explorer-title">Explorer</span>
                <button
                  type="button"
                  class="btn-ghost-icon"
                  onClick={refresh}
                  disabled={!session}
                  title="Rescan the project"
                  aria-label="Rescan the project"
                >
                  {Icons.plus}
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
                      Snoop only lists exported components that return JSX. Check the{' '}
                      <code>include</code> and <code>exclude</code> patterns in{' '}
                      <code>snoop.config.ts</code>.
                    </p>
                  </div>
                ) : query.trim() ? (
                  <FlatTree
                    nodes={filtered}
                    selectedId={selectedId}
                    onSelect={selectComponent}
                    diagnosticCounts={diagnosticCounts}
                  />
                ) : (
                  <Tree
                    items={index!.roots}
                    selectedId={selectedId}
                    collapsed={collapsed}
                    onSelect={selectComponent}
                    onToggle={toggleCollapsed}
                    diagnosticCounts={diagnosticCounts}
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
                    {tokenList.length === 0
                      ? 'No design tokens found.'
                      : 'No tokens in this group.'}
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
                        <span class="runtime-badge live">● Live on this page</span>
                        <span class="usage-route">({currentRoute})</span>
                      </>
                    ) : (
                      <span class="runtime-badge not-live">○ Not on current page</span>
                    )}
                  </div>
                )}
              </div>
            </aside>

            <div class="preview-workspace surface-light">
              <div class="selection-header">
                <div class="selection-identity">
                  <div class="selection-title-row">
                    <h1 class="selection-title">{selected?.name ?? 'No selection'}</h1>
                    {selected && <span class="badge badge-accent">Component</span>}
                  </div>
                  <span class="selection-path">
                    {selected
                      ? `${selected.file}${selectedLine ? `:${selectedLine}` : ''}  ·  ${usageLabel}`
                      : 'Select a component'}
                  </span>
                </div>
                {editorHref ? (
                  <a class="btn" href={editorHref}>
                    Open in editor
                  </a>
                ) : (
                  <button
                    type="button"
                    class="btn"
                    disabled
                    title="Set the `editor` option in snoop.config.ts to enable this"
                  >
                    Open in editor
                  </button>
                )}
              </div>

              <div class="preview-toolbar">
                <div class="toolbar-tabs" role="tablist" aria-label="Preview mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected="true"
                    class="toolbar-tab is-active"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected="false"
                    class="toolbar-tab"
                    disabled
                    title="Source view is planned for a later release"
                  >
                    Source
                  </button>
                </div>
                <div class="toolbar-nav">
                  <button
                    type="button"
                    class="nav-btn"
                    aria-label="Back"
                    disabled={iframeHistoryIndex <= 0}
                    onClick={goBack}
                    title="Back"
                  >
                    {Icons.back}
                  </button>
                  <button
                    type="button"
                    class="nav-btn"
                    aria-label="Forward"
                    disabled={iframeHistoryIndex >= iframeHistory.length - 1}
                    onClick={goForward}
                    title="Forward"
                  >
                    {Icons.forward}
                  </button>
                  <button
                    type="button"
                    class="nav-btn"
                    aria-label="Refresh"
                    onClick={refreshIframe}
                    title="Refresh"
                  >
                    {Icons.refresh}
                  </button>
                  <input
                    type="url"
                    class="nav-url"
                    value={iframeUrl || (session?.appUrl ?? '')}
                    placeholder="Enter URL and press Enter"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        navigateIframe(e.currentTarget.value);
                      }
                    }}
                    onChange={(e) => setIframeUrl(e.target.value)}
                    aria-label="Page URL"
                  />
                </div>
                <div class="toolbar-controls">
                  <button
                    type="button"
                    class={showBoxModel ? 'chip' : 'chip is-off'}
                    aria-pressed={showBoxModel}
                    onClick={() => setShowBoxModel(!showBoxModel)}
                  >
                    <span class="chip-dot" aria-hidden="true" />
                    Box model
                  </button>
                  <button
                    type="button"
                    class={showSkeleton ? 'chip' : 'chip is-off'}
                    aria-pressed={showSkeleton}
                    onClick={() => setShowSkeleton(!showSkeleton)}
                  >
                    <span class="chip-dot" aria-hidden="true" />
                    Skeleton
                  </button>
                  <button
                    type="button"
                    class={isolated ? 'chip' : 'chip is-off'}
                    onClick={toggleIsolated}
                    disabled={!agentConnected}
                    aria-pressed={isolated}
                    title={
                      agentConnected
                        ? 'Hide everything except the selected component'
                        : 'The runtime agent is not connected to the app yet'
                    }
                  >
                    <span class="chip-dot" aria-hidden="true" />
                    Isolate
                  </button>
                  <button
                    type="button"
                    class={inspectEnabled ? 'chip' : 'chip is-off'}
                    onClick={toggleInspect}
                    disabled={!agentConnected}
                    aria-pressed={inspectEnabled}
                    title={
                      agentConnected
                        ? 'Click an element in the app to find its source'
                        : 'The runtime agent is not connected to the app yet'
                    }
                  >
                    <span class="chip-dot" aria-hidden="true" />
                    Inspect
                  </button>
                  <span class="viewport-selector">
                    {Icons.monitor}
                    <span>Desktop</span>
                  </span>
                  <span class="zoom-display">100%</span>
                </div>
              </div>

              <div class="live-canvas">
                {session ? (
                  <iframe
                    ref={iframeRef}
                    class="preview-frame"
                    title="Live app preview"
                    src={iframeUrl || session.appUrl}
                    onLoad={handleIframeLoad}
                  />
                ) : (
                  <div class="canvas-empty">Loading preview…</div>
                )}
              </div>

              {primaryIssue && (
                <div class="issue-banner" role="status">
                  <span class="issue-title">
                    {selectedIssues > 1 ? `01 ` : ''}
                    {diagnosticTitle(primaryIssue)}
                  </span>
                  <span class="issue-detail">
                    {primaryIssue.message} ·{' '}
                    {formatLocation({
                      file: primaryIssue.file,
                      line: primaryIssue.range.start.line,
                    })}
                    {selectedIssues > 1 ? ` · +${selectedIssues - 1} more` : ''}
                  </span>
                </div>
              )}

              {showSkeleton && (
                <div class="skeleton-panel">
                  <div class="skeleton-explanation">
                    <span class="skeleton-title">Skeleton</span>
                    <div class="skeleton-desc">
                      <div>Structure without styling.</div>
                      <div>
                        {selected?.name ?? 'Component'} · {skeleton.length} tagged{' '}
                        {skeleton.length === 1 ? 'element' : 'elements'}
                      </div>
                    </div>
                  </div>
                  <div class="skeleton-diagram">
                    {skeleton.length === 0 ? (
                      <div class="skeleton-row">
                        {agentConnected
                          ? 'This component is not rendered on the current page.'
                          : 'Waiting for the app to connect.'}
                      </div>
                    ) : (
                      skeleton.slice(0, 5).map((row) => (
                        <div
                          key={row.src}
                          class={
                            row.src === selectionSrcs[0] ? 'skeleton-row is-focus' : 'skeleton-row'
                          }
                        >
                          {`<${row.tag}> · line ${row.line}`}
                        </div>
                      ))
                    )}
                    {skeleton.length > 5 && (
                      <div class="skeleton-row">+{skeleton.length - 5} more</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <aside class="inspector" aria-label="Component inspector">
              <div class="inspector-heading">
                <span class="inspector-title">Inspector</span>
                <span class="inspector-subtitle">
                  {selected
                    ? [selected.name, ...sourceKinds, usageLabel].join(' · ')
                    : 'Select a component'}
                </span>
              </div>

              <div class="tabs" role="tablist" aria-label="Inspector sections">
                {(
                  [
                    ['props', 'Props'],
                    ['styles', 'Styles'],
                    ['issues', `Issues · ${selectedIssues}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === id}
                    class={inspectorTab === id ? 'tab is-active' : 'tab'}
                    onClick={() => setInspectorTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {inspectorTab === 'props' && (
                <div class="style-declarations">
                  {!selected ? (
                    <div class="muted-note">Select a component.</div>
                  ) : selected.props.length === 0 ? (
                    <div class="muted-note">{selected.name} takes no props.</div>
                  ) : (
                    selected.props.map((prop) => (
                      <div class="style-declaration" key={prop.name}>
                        <div class="decl-header">
                          <span class="decl-label">{prop.name}</span>
                          <span class="decl-value">{prop.required ? 'required' : 'optional'}</span>
                        </div>
                        {prop.type && <span class="decl-token">{prop.type}</span>}
                        {prop.defaultValue !== undefined && (
                          <span class="decl-source">Default · {prop.defaultValue}</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'styles' && (
                <div class="style-declarations">
                  {showBoxModel && activeDetail && <BoxModel detail={activeDetail} />}
                  {!activeDetail ? (
                    <div class="muted-note">
                      {selectedSources.length === 0
                        ? agentConnected
                          ? `${selected?.name ?? 'This component'} is not rendered on the current page. Navigate the preview to a page that uses it.`
                          : 'Waiting for the app preview to connect.'
                        : 'Reading element styles…'}
                    </div>
                  ) : styleCards.length === 0 ? (
                    <div class="muted-note">
                      No author styles were traced for this element. Use Inspect to pick another
                      element.
                    </div>
                  ) : (
                    <>
                      {styleCards.slice(0, MAX_STYLE_CARDS).map((card) => (
                        <StyleCardView key={card.key} card={card} usageCount={usageCount} />
                      ))}
                      {styleCards.length > MAX_STYLE_CARDS && (
                        <div class="muted-note">
                          +{styleCards.length - MAX_STYLE_CARDS} more declarations
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {inspectorTab === 'issues' && (
                <div class="style-declarations">
                  {selectedDiagnostics.length === 0 ? (
                    <div class="muted-note">
                      No issues found for {selected?.name ?? 'this component'}.
                    </div>
                  ) : (
                    selectedDiagnostics.map((diagnostic) => (
                      <div
                        class="style-declaration style-declaration-error"
                        key={diagnostic.fingerprint}
                      >
                        <div class="decl-header">
                          <span class="decl-label">{diagnosticTitle(diagnostic)}</span>
                          <span class="decl-value">{diagnostic.severity}</span>
                        </div>
                        <span class="decl-near-match">{diagnostic.message}</span>
                        <span class="decl-file">
                          {formatLocation({
                            file: diagnostic.file,
                            line: diagnostic.range.start.line,
                          })}
                        </span>
                        {diagnostic.fix && (
                          <span class="decl-token">Replace with {diagnostic.fix.text}</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              <div class="mvp-notice">
                <span>MVP · Snoop is read-only; nothing here changes your source.</span>
                <span class="link">Apply to source is planned for v1.</span>
              </div>
            </aside>
          </main>
          <footer class="status-bar">
            <div class="status-left">
              <div
                class={`connection-indicator is-${connection}`}
                title={connectionLabel(connection)}
              >
                <span class="connection-dot" aria-hidden="true" />
                <span>
                  {connection === 'open'
                    ? `Connected to ${host}`
                    : connection === 'connecting'
                      ? 'Connecting…'
                      : 'Offline, retrying'}
                </span>
              </div>
              <span>{agentConnected ? 'App connected' : 'No app'}</span>
              <span>React · TypeScript</span>
            </div>
            <div class="status-right">
              <span>{statusLabel(status)}</span>
              {stats && (
                <span>
                  {stats.files} files · {stats.cachedFiles} cached
                </span>
              )}
              <span>Snoop UI</span>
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

// Tree components ------------------------------------------------------------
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
  const total = diagnosticCounts.get(node.id)?.total ?? 0;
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
        <span class="tree-item-icon">{hasChildren ? Icons.layers : Icons.box}</span>
        <span class="tree-item-text">{node.name}</span>
        <span class="tree-item-status">
          <span class={total > 0 ? 'status-dot has-issues' : 'status-dot'} aria-hidden="true" />
          {total > 0 ? `${total} ${total === 1 ? 'issue' : 'issues'}` : 'Clear'}
        </span>
      </button>
    </div>
  );
}

function StyleCardView({ card, usageCount }: { card: StyleCard; usageCount: number }) {
  const { source, issue } = card;
  const fromLabel =
    source.kind === 'inline'
      ? 'from style attribute in'
      : source.kind === 'tailwind'
        ? 'from utility class in'
        : `from ${card.selector ?? sourceLabel(source)} in`;
  const affects = source.kind === 'css-module' || source.kind === 'stylesheet';

  return (
    <div class={issue ? 'style-declaration style-declaration-error' : 'style-declaration'}>
      <div class="decl-header">
        <span class="decl-label">{card.title}</span>
        <span class="decl-value">{card.value}</span>
      </div>
      {card.token ? (
        <span class="decl-token">Token · {card.token}</span>
      ) : issue ? (
        <span class="decl-token">
          Hardcoded{issue.fix ? ` · use ${issue.fix.text}` : ` · ${diagnosticTitle(issue)}`}
        </span>
      ) : null}
      {card.computed && <span class="decl-source">Computed · {card.computed}</span>}
      <span class="decl-source">{fromLabel}</span>
      <span class="decl-file">{formatLocation(source)}</span>
      {affects && usageCount > 0 && (
        <span class="decl-affects">
          affects {usageCount} {usageCount === 1 ? 'place' : 'places'}
        </span>
      )}
      {issue && <span class="decl-near-match">{issue.message}</span>}
    </div>
  );
}

function BoxModel({ detail }: { detail: ElementDetail }) {
  const sides = (prefix: string, suffix = ''): string =>
    ['top', 'right', 'bottom', 'left']
      .map((side) => (detail.style[`${prefix}-${side}${suffix}`] ?? '0px').replace(/px$/, ''))
      .join(' ');

  return (
    <div class="style-declaration">
      <div class="decl-header">
        <span class="decl-label">Box model</span>
        <span class="decl-value">
          {Math.round(detail.rect.width)} × {Math.round(detail.rect.height)}
        </span>
      </div>
      <dl class="box-model">
        <dt>margin</dt>
        <dd>{sides('margin')}</dd>
        <dt>border</dt>
        <dd>{sides('border', '-width')}</dd>
        <dt>padding</dt>
        <dd>{sides('padding')}</dd>
      </dl>
      <span class="decl-source">
        &lt;{detail.tag}&gt; · {detail.src.split('/').pop()}
      </span>
    </div>
  );
}
