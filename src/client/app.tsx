import {
  OVERFLOW_TABS,
  PRIMARY_TABS,
  isOverflowTab,
  moreLabel,
  tabLabel,
  type InspectorTab,
} from './inspector-tabs.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  connectSocket,
  fetchManifest,
  fetchSession,
  fetchStatus,
  fetchDiagnostics,
  fetchStyles,
  fetchComponentTests,
  postMeasured,
  requestRefresh,
  sendRelay,
  type ComponentTestResult,
  type ScanSnapshot,
  type ScanStatus,
  type SessionInfo,
  DEFAULT_SWEEP,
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
  sameElements,
  skeletonRows,
  sourceLabel,
  tokenCategory,
  tokenStats,
  type StyleCard,
  type TokenCategory,
} from './insights.js';
import {
  createPassiveRecorder,
  createSettler,
  discoverLinks,
  findingKey,
  mergeFindings,
  nextRoutes,
  normalizeRoute,
  routeChips,
  type Settler,
} from './sweep.js';
import { buildContainmentIndex, type ContainmentIndex } from '@snoopui/core/scanner/containment.js';
import { createStyleIndexer } from '@snoopui/core/styles/provenance.js';
import type {
  AgentMessage,
  ElementDetail,
  MeasuredElement,
} from '@snoopui/core/runtime/protocol.js';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Diagnostic, DiagnosticsFile } from '@snoopui/core/schema/diagnostics.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import { UsagePanel } from './usage-panel.js';
import { StatesPanel } from './states-panel.js';
import { CascadeView } from './cascade-view.js';
import { ImpactView } from './impact-view.js';
import { DiffPage } from './diff-page.js';
import { isUsagePath, isDiffPath } from './usage.js';

type ConnectionState = 'connecting' | 'open' | 'closed';
type ViewMode = 'canvas' | 'inspector';

const CANVAS_PATH = '/__snoop/canvas.html';

const EMPTY_DIAGNOSTICS: readonly Diagnostic[] = [];
const MAX_ROUTE_ROWS = 20;

interface RouteResult {
  elementCount: number;
  diagnostics: Diagnostic[];
  visitedAt: number;
}

type SweepPhase = 'idle' | 'running' | 'done' | 'aborted';

interface SweepProgress {
  phase: SweepPhase;
  done: number;
  total: number;
  current?: string;
  /** Routes that never reported measurements before the timeout. */
  skipped: string[];
}

const emptyDocument = { querySelectorAll: () => [] as never[] };

const IDLE_SWEEP: SweepProgress = { phase: 'idle', done: 0, total: 0, skipped: [] };

interface SweepRuntime {
  active: boolean;
  abort: boolean;
  /** True once the iframe fired `load` for the route being swept. */
  loaded: boolean;
  settler: Settler | null;
}

function readIframeRoute(iframe: HTMLIFrameElement | null): string | undefined {
  try {
    const href = iframe?.contentWindow?.location.href;
    return href ? normalizeRoute(href, window.location.origin) : undefined;
  } catch {
    return undefined;
  }
}
const MAX_STYLE_CARDS = 12;

const RECONNECT_DELAY = 1500;

const Icons = {
  scan: (
    <svg viewBox="0 0 18 18" fill="none" class="icon" aria-hidden="true">
      <path
        d="M3 6.5V4.5A1.5 1.5 0 0 1 4.5 3H6.5M11.5 3H13.5A1.5 1.5 0 0 1 15 4.5V6.5M15 11.5V13.5A1.5 1.5 0 0 1 13.5 15H11.5M6.5 15H4.5A1.5 1.5 0 0 1 3 13.5V11.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="9" r="1.5" fill="currentColor" />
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
      <path
        d="M10 4L6 8L10 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  forward: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M6 4L10 8L6 12"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  refresh: (
    <svg viewBox="0 0 16 16" fill="none" class="icon" aria-hidden="true">
      <path
        d="M8 3C10.2 3 12 4.8 12 7C12 8.2 11.2 9.2 10 9.7V14M8 3L4 6L4 3.5M8 21C5.8 21 4 19.2 4 17C4 15.8 4.8 14.8 6 14.3V9M8 21L12 18L12 19.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
};

/** Most routes kept in the session results (oldest evicted first). */
const MAX_ROUTE_RESULTS = 100;

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [snapshot, setSnapshot] = useState<ScanSnapshot | null>(null);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [fatal, setFatal] = useState<string | null>(null);
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [transportError, setTransportError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [agentConnected, setAgentConnected] = useState(false);
  const [inspectEnabled, setInspectEnabled] = useState(false);
  const [isolated, setIsolated] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('canvas');
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const [elements, setElements] = useState<MeasuredElement[]>([]);
  const [detail, setDetail] = useState<ElementDetail | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsFile | null>(null);
  const [styles, setStyles] = useState<StyleIndex | null>(null);
  const [focusSrc, setFocusSrc] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('props');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMoreOpen(false);
      moreRef.current?.querySelector<HTMLElement>('button')?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    moreRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);
  const [testResult, setTestResult] = useState<ComponentTestResult | null>(null);
  const [testsLoading, setTestsLoading] = useState(false);
  const [testsError, setTestsError] = useState<string | null>(null);
  const [showBoxModel, setShowBoxModel] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [tokenFilter, setTokenFilter] = useState<TokenCategory | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [routeResults, setRouteResults] = useState<ReadonlyMap<string, RouteResult>>(
    () => new Map(),
  );
  const [sweepProgress, setSweepProgress] = useState<SweepProgress>(IDLE_SWEEP);
  const [discoveredRoutes, setDiscoveredRoutes] = useState<string[]>([]);
  const sweepRef = useRef<SweepRuntime>({
    active: false,
    abort: false,
    loaded: false,
    settler: null,
  });
  const sessionRef = useRef<SessionInfo | null>(null);
  const elementsRef = useRef<MeasuredElement[]>([]);
  const socketRef = useRef<WebSocket | null>(null);
  const containmentRef = useRef<ContainmentIndex | null>(null);
  const selectionRef = useRef<string[]>([]);
  const inspectRef = useRef(false);
  const lastSelectKey = useRef<string | null>(null);
  const isolateRef = useRef(false);
  const viewModeRef = useRef<ViewMode>('canvas');
  // Set by a tree click so the next `select` also recentres the preview.
  const pendingReveal = useRef(false);

  // Iframe navigation
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const [iframeHistory, setIframeHistory] = useState<string[]>([]);
  const [iframeHistoryIndex, setIframeHistoryIndex] = useState<number>(-1);

  const navigateIframe = useCallback(
    (url: string) => {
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
    },
    [iframeHistory, iframeHistoryIndex],
  );

  const goBack = useCallback(() => {
    if (iframeHistoryIndex > 0) {
      const newIndex = iframeHistoryIndex - 1;
      const url = iframeHistory[newIndex];
      if (url === undefined) return;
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
      if (url === undefined) return;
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
    if (viewModeRef.current === 'canvas') {
      // A stale plugin build or an adapter without canvas support can answer
      // `/__snoop/canvas.html` with a JSON error body. Never display raw JSON
      // in the canvas; fall back to the live app inspector with an explanation.
      try {
        const doc = iframeRef.current?.contentDocument;
        const text = doc?.body?.textContent?.trim() ?? '';
        if (doc && (!doc.contentType.includes('text/html') || /^\{"error":/.test(text))) {
          setCanvasNotice(
            'Isolated canvas is unavailable from this adapter. Rebuild the Snoop Vite plugin to enable it; showing the live app inspector instead.',
          );
          setViewMode('inspector');
        }
      } catch {
        // A cross-origin document cannot be inspected; leave the canvas alone.
      }
      return;
    }
    if (sweepRef.current.active) {
      // A sweep navigates by src only and keeps the user's history untouched.
      // Drop anything measured before this document finished loading (it may
      // belong to the outgoing page), then ask the agent to report again.
      sweepRef.current.loaded = true;
      elementsRef.current = [];
      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) sendRelay(socket, { kind: 'sync' });
      return;
    }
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
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap(): Promise<void> {
      try {
        const sessionInfo = await fetchSession();
        if (cancelled) return;
        setSession(sessionInfo);
        if (sessionInfo.canvas === false) {
          setViewMode('inspector');
          setCanvasNotice(
            'Isolated canvas is only available with the Vite adapter. Showing the live app inspector instead.',
          );
        }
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

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    viewModeRef.current = viewMode;
    // Measurements from the other frame must not leak into the new mode.
    setElements([]);
    elementsRef.current = [];
    setDetail(null);
    setFocusSrc(null);
    lastSelectKey.current = null;
  }, [viewMode]);

  /** Post one route's elements for the measured rules and replace that route's results. */
  const commitRoute = useCallback(
    async (route: string, measured: MeasuredElement[]): Promise<boolean> => {
      const token = sessionRef.current?.token;
      if (!token) return false;
      try {
        const found = await postMeasured(token, route, measured);
        setRouteResults((current) => {
          const next = new Map(current);
          next.delete(route);
          // Keep the session bounded: drop the oldest routes beyond the cap.
          while (next.size >= MAX_ROUTE_RESULTS) {
            const oldest = next.keys().next();
            if (oldest.done) break;
            next.delete(oldest.value);
          }
          next.set(route, {
            elementCount: measured.length,
            diagnostics: found,
            visitedAt: Date.now(),
          });
          return next;
        });
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const passiveRecorder = useMemo(
    () =>
      createPassiveRecorder<MeasuredElement>({
        readRoute: () => readIframeRoute(iframeRef.current),
        commit: (route, measured) => void commitRoute(route, measured),
        isBusy: () => sweepRef.current.active,
        settleMs: () => sessionRef.current?.sweep?.settleMs ?? DEFAULT_SWEEP.settleMs,
      }),
    [commitRoute],
  );

  const handleRelay = useCallback(
    (message: AgentMessage) => {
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
          // During a sweep, elements that arrive before the new document loads
          // belong to the outgoing page.
          if (sweepRef.current.active && !sweepRef.current.loaded) break;
          // Skip the state update when the frame repeats the previous one.
          if (!sameElements(elementsRef.current, message.elements)) {
            setElements(message.elements);
            elementsRef.current = message.elements;
          }
          if (sweepRef.current.active) {
            if (sweepRef.current.loaded) sweepRef.current.settler?.bump();
          } else if (viewModeRef.current === 'inspector') {
            // Passive accumulation: record the route the user is looking at once it is quiet.
            // The isolated canvas is not an app route.
            passiveRecorder.observe(message.elements);
          }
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
    },
    [passiveRecorder],
  );

  useEffect(() => () => passiveRecorder.cancel(), [passiveRecorder]);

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

  const staticDiagnostics =
    diagnostics?.diagnostics ?? snapshot?.diagnostics.diagnostics ?? EMPTY_DIAGNOSTICS;
  const sweptFindings = useMemo(
    () => mergeFindings(new Map([...routeResults].map(([route, r]) => [route, r.diagnostics]))),
    [routeResults],
  );
  const sweptRoutes = useMemo(
    () => new Map(sweptFindings.map((f) => [findingKey(f.diagnostic), f.routes])),
    [sweptFindings],
  );
  // Static diagnostics plus measured findings from every route seen so far.
  const allDiagnostics = useMemo(() => {
    const known = new Set(staticDiagnostics.map(findingKey));
    return [
      ...staticDiagnostics,
      ...sweptFindings.map((f) => f.diagnostic).filter((d) => !known.has(findingKey(d))),
    ];
  }, [staticDiagnostics, sweptFindings]);

  const diagnosticCounts = useMemo(
    () =>
      snapshot && diagnostics
        ? computeDiagnosticCounts(snapshot.manifest.nodes, {
            ...diagnostics,
            diagnostics: allDiagnostics,
          })
        : new Map(),
    [snapshot, diagnostics, allDiagnostics],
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

  const handleViewportChange = useCallback((width: number) => {
    setViewportWidth(width);
    const iframe = iframeRef.current;
    if (iframe && width > 0) {
      iframe.style.width = `${width}px`;
    }
  }, []);

  const selected = selectedId ? (index?.byId.get(selectedId) ?? null) : null;
  const status = snapshot?.status ?? 'idle';
  const stats = snapshot?.stats;
  const filtered = useMemo(() => (index ? filterNodes(index.nodes, query) : []), [index, query]);
  const deadIds = useMemo(
    () => new Set((snapshot?.manifest.deadComponents ?? []).map((entry) => entry.id)),
    [snapshot],
  );
  const canvasUrl = `${CANVAS_PATH}${selectedId ? `?component=${encodeURIComponent(selectedId)}` : ''}`;
  const previewSrc = viewMode === 'canvas' ? canvasUrl : iframeUrl || (session?.appUrl ?? '');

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

  const abortSweep = useCallback(() => {
    sweepRef.current.abort = true;
    sweepRef.current.settler?.cancel();
  }, []);

  const clearSweep = useCallback(() => {
    setRouteResults(new Map());
    setDiscoveredRoutes([]);
    setSweepProgress(IDLE_SWEEP);
  }, []);

  const runSweep = useCallback(async () => {
    const runtime = sweepRef.current;
    const iframe = iframeRef.current;
    const sessionInfo = sessionRef.current;
    if (!iframe || !sessionInfo || runtime.active || viewModeRef.current !== 'inspector') return;

    const settings = sessionInfo.sweep ?? DEFAULT_SWEEP;
    const origin = window.location.origin;
    const startRoute = readIframeRoute(iframe);
    let originalHref = iframe.src;
    try {
      originalHref = iframe.contentWindow?.location.href ?? originalHref;
    } catch {
      // Keep the src attribute.
    }

    passiveRecorder.cancel();
    runtime.active = true;
    runtime.abort = false;
    const savedInspect = inspectRef.current;
    if (savedInspect) {
      inspectRef.current = false;
      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        sendRelay(socket, { kind: 'inspect', enabled: false });
      }
    }

    const queue: string[] = [];
    if (startRoute) queue.push(startRoute);
    for (const route of settings.routes) {
      const normalized = normalizeRoute(route, origin);
      if (normalized) queue.push(normalized);
    }
    const visited = new Set<string>();
    const skipped: string[] = [];

    const progress = (phase: SweepPhase, current?: string): void => {
      const pending = nextRoutes(queue, visited, settings.maxRoutes).length;
      setSweepProgress({
        phase,
        done: phase === 'running' ? Math.max(0, visited.size - 1) : visited.size,
        total: visited.size + pending,
        ...(current ? { current } : {}),
        skipped: [...skipped],
      });
    };

    try {
      while (!runtime.abort) {
        const route = nextRoutes(queue, visited, settings.maxRoutes)[0];
        if (!route) break;
        visited.add(route);
        progress('running', route);

        elementsRef.current = [];
        runtime.loaded = false;
        const settler = createSettler(settings.settleMs);
        runtime.settler = settler;
        iframe.src = `${origin}${route}`;
        const reason = await settler.done;
        runtime.settler = null;
        if (reason === 'cancelled' || runtime.abort) break;

        const measured = elementsRef.current;
        if (reason === 'timeout' && measured.length === 0) {
          skipped.push(route);
          continue;
        }

        // An app may redirect, so key the result by where the iframe actually is.
        const resolved = readIframeRoute(iframe) ?? route;
        visited.add(resolved);
        await commitRoute(resolved, measured);

        try {
          const found = discoverLinks(iframe.contentDocument ?? emptyDocument, origin);
          queue.push(...found);
          setDiscoveredRoutes((current) => [...new Set([...current, ...found])].sort());
        } catch {
          // The document is not readable (framing or navigation in progress).
        }
      }
    } finally {
      const aborted = runtime.abort;
      iframe.src = originalHref;
      runtime.active = false;
      runtime.settler = null;
      if (savedInspect) {
        inspectRef.current = true;
        const socket = socketRef.current;
        if (socket && socket.readyState === WebSocket.OPEN) {
          sendRelay(socket, { kind: 'inspect', enabled: true });
        }
      }
      progress(aborted ? 'aborted' : 'done');
    }
  }, [commitRoute, passiveRecorder]);

  const toggleIsolated = useCallback(() => {
    const next = !isolated;
    isolateRef.current = next;
    setIsolated(next);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN)
      sendRelay(socket, { kind: 'isolate', enabled: next });
  }, [isolated]);

  const selectedDiagnostics = useMemo(
    () => (selected ? allDiagnostics.filter((d) => diagnosticBelongsTo(selected, d)) : []),
    [selected, allDiagnostics],
  );
  const runTests = useCallback(async (id: string) => {
    const token = sessionRef.current?.token;
    if (!token) return;
    setTestsLoading(true);
    setTestsError(null);
    try {
      setTestResult(await fetchComponentTests(token, id));
    } catch (error) {
      setTestResult(null);
      setTestsError(error instanceof Error ? error.message : String(error));
    } finally {
      setTestsLoading(false);
    }
  }, []);

  useEffect(() => {
    setTestResult(null);
    setTestsError(null);
  }, [selectedId]);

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

  // True when the selected component has measured elements in the current frame
  // (the isolated canvas in canvas mode, the visible route in inspector mode).
  const isCurrentlyRendered = selectedSources.length > 0;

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
  const basePath = session?.basePath ?? '/ui';
  const usagePage = isUsagePath(pathname, basePath);
  const diffPage = isDiffPath(pathname, basePath);
  const goTo = (target: string) => {
    window.history.pushState(null, '', target);
    setPathname(window.location.pathname);
  };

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
          <span class="mvp-tag">Workbench · Local</span>
          <span class="workspace-summary">
            {snapshot
              ? `${snapshot.manifest.nodes.length} components · ${issueTotal} ${issueTotal === 1 ? 'issue' : 'issues'}`
              : 'Waiting for the first scan'}
          </span>
          <a
            class="btn btn-secondary"
            href={usagePage || diffPage ? basePath : `${basePath.replace(/\/+$/, '')}/usage`}
            onClick={(e) => {
              e.preventDefault();
              goTo(usagePage || diffPage ? basePath : `${basePath.replace(/\/+$/, '')}/usage`);
            }}
          >
            {usagePage ? 'Inspector' : diffPage ? 'Inspector' : 'Usage map'}
          </a>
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

          {usagePage && (
            <UsagePanel
              manifest={snapshot?.manifest ?? null}
              onSelect={(id) => {
                selectComponent(id);
                goTo(basePath);
              }}
            />
          )}

          {diffPage && (
            <DiffPage manifest={snapshot?.manifest ?? null} onBack={() => goTo(basePath)} />
          )}

          <main class="workbench" hidden={usagePage || diffPage}>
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
                        <span class="runtime-badge live">
                          ● {viewMode === 'canvas' ? 'Rendered in canvas' : 'Live on this page'}
                        </span>
                        {viewMode === 'inspector' && (
                          <span class="usage-route">({currentRoute})</span>
                        )}
                      </>
                    ) : (
                      <span class="runtime-badge not-live">○ Not rendered</span>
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
                <div class="toolbar-tabs" role="tablist" aria-label="Canvas mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'canvas'}
                    class={viewMode === 'canvas' ? 'toolbar-tab is-active' : 'toolbar-tab'}
                    disabled={session?.canvas === false}
                    onClick={() => setViewMode('canvas')}
                    title={
                      session?.canvas === false
                        ? 'Isolated canvas requires the Vite adapter'
                        : 'Render the selected component in isolation'
                    }
                  >
                    Canvas
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewMode === 'inspector'}
                    class={viewMode === 'inspector' ? 'toolbar-tab is-active' : 'toolbar-tab'}
                    onClick={() => setViewMode('inspector')}
                    title="Inspect the running app in context"
                  >
                    App
                  </button>
                </div>
                {viewMode === 'inspector' && (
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
                      onChange={(e) => setIframeUrl(e.currentTarget.value)}
                      aria-label="Page URL"
                    />
                  </div>
                )}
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
                  {viewMode === 'inspector' && (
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
                  )}
                  <button
                    type="button"
                    class={inspectEnabled ? 'chip' : 'chip is-off'}
                    onClick={toggleInspect}
                    disabled={!agentConnected || sweepProgress.phase === 'running'}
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

              {canvasNotice && (
                <div class="canvas-notice" role="status">
                  {canvasNotice}
                </div>
              )}

              <div class="live-canvas">
                {session ? (
                  <iframe
                    key={viewMode}
                    ref={iframeRef}
                    class="preview-frame"
                    title={viewMode === 'canvas' ? 'Isolated component canvas' : 'Live app preview'}
                    src={previewSrc}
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

            <aside class="inspector" aria-label="Component properties">
              <div class="inspector-heading">
                <span class="inspector-title">Properties</span>
                <span class="inspector-subtitle">
                  {selected
                    ? [selected.name, ...sourceKinds, usageLabel].join(' · ')
                    : 'Select a component'}
                </span>
              </div>

              <div class="tabs" role="tablist" aria-label="Inspector sections">
                {PRIMARY_TABS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === id}
                    class={inspectorTab === id ? 'tab is-active' : 'tab'}
                    onClick={() => setInspectorTab(id)}
                  >
                    {tabLabel(id, selectedIssues)}
                  </button>
                ))}
                <div class="tab-more" ref={moreRef}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isOverflowTab(inspectorTab)}
                    aria-haspopup="menu"
                    aria-expanded={moreOpen}
                    class={isOverflowTab(inspectorTab) ? 'tab is-active' : 'tab'}
                    onClick={() => setMoreOpen((open) => !open)}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown' && !moreOpen) {
                        event.preventDefault();
                        setMoreOpen(true);
                      }
                    }}
                  >
                    {moreLabel(inspectorTab)}
                    <span class="tab-caret" aria-hidden="true">
                      ▾
                    </span>
                  </button>
                  {moreOpen && (
                    <div
                      class="tab-menu"
                      role="menu"
                      aria-label="More inspector sections"
                      onKeyDown={(event) => {
                        const items = Array.from(
                          event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
                        );
                        const index = items.indexOf(document.activeElement as HTMLElement);
                        if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          items[(index + 1) % items.length]?.focus();
                        } else if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          items[(index - 1 + items.length) % items.length]?.focus();
                        }
                      }}
                    >
                      {OVERFLOW_TABS.map((id) => (
                        <button
                          key={id}
                          type="button"
                          role="menuitem"
                          class={inspectorTab === id ? 'tab-menu-item is-active' : 'tab-menu-item'}
                          onClick={() => {
                            setInspectorTab(id);
                            setMoreOpen(false);
                          }}
                        >
                          {tabLabel(id)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {inspectorTab === 'props' && (
                <div class="style-declarations">
                  {!selected ? (
                    <div class="muted-note">Select a component.</div>
                  ) : (
                    <>
                      <span class="section-title">Declared props</span>
                      {selected.props.length === 0 ? (
                        <div class="muted-note">{selected.name} takes no declared props.</div>
                      ) : (
                        selected.props.map((prop) => (
                          <div class="style-declaration" key={prop.name}>
                            <div class="decl-header">
                              <span class="decl-label">{prop.name}</span>
                              <span class="decl-value">
                                {prop.required ? 'required' : 'optional'}
                              </span>
                            </div>
                            {prop.type && <span class="decl-token">{prop.type}</span>}
                            {prop.defaultValue !== undefined && (
                              <span class="decl-source">Default · {prop.defaultValue}</span>
                            )}
                          </div>
                        ))
                      )}
                      <span class="section-title">Runtime</span>
                      {activeDetail ? (
                        <div class="style-declaration">
                          <div class="decl-header">
                            <span class="decl-label">&lt;{activeDetail.tag}&gt;</span>
                            <span class="decl-value">
                              {Math.round(activeDetail.rect.width)} ×{' '}
                              {Math.round(activeDetail.rect.height)}
                            </span>
                          </div>
                          {['display', 'color', 'background-color', 'font-size', 'border-radius']
                            .filter((property) => activeDetail.style[property])
                            .map((property) => (
                              <div class="decl-header" key={property}>
                                <span class="decl-source">{property}</span>
                                <span class="decl-value">{activeDetail.style[property]}</span>
                              </div>
                            ))}
                          <span class="decl-file">
                            &lt;{activeDetail.tag}&gt; · {activeDetail.src.split('/').pop()}
                          </span>
                        </div>
                      ) : (
                        <div class="muted-note">
                          {agentConnected
                            ? `${selected.name} is not rendered in the current ${viewMode === 'canvas' ? 'canvas' : 'page'}.`
                            : 'Waiting for the canvas to connect.'}
                        </div>
                      )}
                      <span class="section-title">Component</span>
                      <div class="style-declaration">
                        <div class="decl-header">
                          <span class="decl-label">{selected.name}</span>
                          <span class="decl-value">{selected.exportName ?? 'default'}</span>
                        </div>
                        <span class="decl-file">
                          {formatLocation({
                            file: selected.file,
                            line: selected.loc?.start.line ?? 1,
                          })}
                        </span>
                        <span class="decl-source">{usageLabel}</span>
                      </div>
                    </>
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
                  <SweepPanel
                    settings={session?.sweep ?? DEFAULT_SWEEP}
                    progress={sweepProgress}
                    results={routeResults}
                    discovered={discoveredRoutes}
                    findingCount={sweptFindings.length}
                    disabled={!agentConnected || viewMode !== 'inspector'}
                    onSweep={() => void runSweep()}
                    onAbort={abortSweep}
                    onClear={clearSweep}
                  />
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
                        <RouteChips routes={sweptRoutes.get(findingKey(diagnostic))} />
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

              {inspectorTab === 'tests' && (
                <div class="style-declarations">
                  <div class="test-run-bar">
                    <span class="section-title">Per-component tests</span>
                    <button
                      type="button"
                      class="chip"
                      disabled={!selected || testsLoading}
                      onClick={() => selected && void runTests(selected.id)}
                    >
                      <span class="chip-dot" aria-hidden="true" />
                      {testsLoading ? 'Running…' : 'Run tests'}
                    </button>
                  </div>

                  {!selected ? (
                    <div class="muted-note">Select a component to run its tests.</div>
                  ) : (
                    <>
                      <span class="section-title">Snoop diagnostics</span>
                      {(testResult?.diagnostics ?? selectedDiagnostics).length === 0 ? (
                        <div class="muted-note">No Snoop diagnostics for {selected.name}.</div>
                      ) : (
                        (testResult?.diagnostics ?? selectedDiagnostics).map((diagnostic) => (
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
                          </div>
                        ))
                      )}

                      <span class="section-title">Project tests</span>
                      {testsError ? (
                        <div class="style-declaration style-declaration-error">
                          <span class="decl-label">Could not run tests</span>
                          <span class="decl-near-match">{testsError}</span>
                        </div>
                      ) : !testResult ? (
                        <div class="muted-note">
                          Run Vitest or Jest tests filtered to {selected.name}.
                        </div>
                      ) : testResult.runnerError ? (
                        <div class="muted-note">{testResult.runnerError}</div>
                      ) : testResult.total === 0 ? (
                        <div class="muted-note">
                          No {testResult.runner} tests found for {selected.name}.
                        </div>
                      ) : (
                        <>
                          <div class="test-summary">
                            <span class="decl-label">{testResult.runner}</span>
                            <span class="test-status test-status-passed">
                              {testResult.passed} passed
                            </span>
                            {testResult.failed > 0 && (
                              <span class="test-status test-status-failed">
                                {testResult.failed} failed
                              </span>
                            )}
                            {testResult.skipped > 0 && (
                              <span class="test-status test-status-skipped">
                                {testResult.skipped} skipped
                              </span>
                            )}
                          </div>
                          {testResult.tests.map((test, index) => (
                            <div
                              class={`style-declaration${test.status === 'failed' ? ' style-declaration-error' : ''}`}
                              key={`${test.name}:${String(index)}`}
                            >
                              <div class="decl-header">
                                <span class="decl-label">{test.name}</span>
                                <span class={`test-status test-status-${test.status}`}>
                                  {test.status}
                                </span>
                              </div>
                              {test.durationMs !== undefined && (
                                <span class="decl-source">{Math.round(test.durationMs)} ms</span>
                              )}
                              {test.message && <pre class="test-message">{test.message}</pre>}
                              {test.file && <span class="decl-file">{test.file}</span>}
                            </div>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {inspectorTab === 'states' && (
                <StatesPanel
                  selectedSources={selectionSrcs}
                  elements={elements}
                  socket={socketRef.current}
                  onViewportChange={handleViewportChange}
                  currentViewport={viewportWidth}
                />
              )}

              {inspectorTab === 'cascade' && (
                <CascadeView
                  manifest={snapshot?.manifest ?? null}
                  styleIndex={styles}
                  selectedSources={selectionSrcs}
                  elements={elements}
                  detail={detail}
                />
              )}

              {inspectorTab === 'impact' && (
                <ImpactView manifest={snapshot?.manifest ?? null} styleIndex={styles} />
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

function RouteChips({ routes }: { routes: readonly string[] | undefined }) {
  if (!routes || routes.length === 0) return null;
  const { shown, more } = routeChips(routes);
  return (
    <span class="route-chips" title={routes.join(', ')}>
      {shown.map((route) => (
        <span class="route-chip" key={route}>
          {route}
        </span>
      ))}
      {more > 0 && <span class="route-chip">+{more}</span>}
    </span>
  );
}

interface SweepPanelProps {
  settings: { routes: string[]; maxRoutes: number };
  progress: SweepProgress;
  results: ReadonlyMap<string, RouteResult>;
  discovered: readonly string[];
  findingCount: number;
  disabled: boolean;
  onSweep(): void;
  onAbort(): void;
  onClear(): void;
}

function SweepPanel(props: SweepPanelProps) {
  const { progress, results, settings } = props;
  const running = progress.phase === 'running';
  const measured = [...results.keys()].sort();
  const pending = [...new Set([...settings.routes, ...props.discovered])]
    .filter((route) => !results.has(route))
    .sort();
  const rows = [...measured, ...pending].slice(0, MAX_ROUTE_ROWS);
  const hidden = measured.length + pending.length - rows.length;

  return (
    <div class="sweep-panel">
      <div class="sweep-actions">
        {running ? (
          <button type="button" class="chip" onClick={props.onAbort}>
            Abort
          </button>
        ) : (
          <button
            type="button"
            class="chip"
            onClick={props.onSweep}
            disabled={props.disabled}
            title="Visit routes in the preview and measure each one. Nothing is clicked or submitted."
          >
            Sweep routes
          </button>
        )}
        <button
          type="button"
          class="chip is-off"
          onClick={props.onClear}
          disabled={running || measured.length === 0}
        >
          Clear
        </button>
      </div>
      <span class="sweep-summary" role="status">
        {running
          ? `Sweeping ${progress.done + 1} of ${progress.total}: ${progress.current ?? ''}`
          : progress.phase === 'aborted'
            ? `Sweep aborted after ${progress.done} of ${progress.total} routes.`
            : progress.phase === 'done'
              ? `Swept ${progress.done} ${progress.done === 1 ? 'route' : 'routes'}.`
              : 'Routes you visit are measured automatically.'}
        {measured.length > 0 &&
          ` ${measured.length} measured · ${props.findingCount} ${props.findingCount === 1 ? 'finding' : 'findings'}.`}
        {progress.skipped.length > 0 &&
          ` No measurements from ${progress.skipped.join(', ')} (timed out).`}
      </span>
      {rows.length > 0 && (
        <ul class="sweep-routes">
          {rows.map((route) => {
            const result = results.get(route);
            return (
              <li key={route} class="sweep-route">
                <span class="route-chip">{route}</span>
                <span class="sweep-route-count">
                  {result
                    ? `${result.diagnostics.length} ${result.diagnostics.length === 1 ? 'finding' : 'findings'}`
                    : 'not measured'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {hidden > 0 && <span class="sweep-summary">+{hidden} more routes</span>}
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
