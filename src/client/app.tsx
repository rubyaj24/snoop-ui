import type { InspectorTab } from './inspector-tabs.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  connectSocket,
  fetchIsolation,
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
  type SessionInfo,
  DEFAULT_SWEEP,
} from './api.js';
import {
  filterNodes,
  indexManifest,
  computeDiagnosticCounts,
  diagnosticBelongsTo,
} from './tree.js';
import {
  buildStyleCards,
  sameElements,
  skeletonRows,
  sourceLabel,
  tokenCategory,
  tokenStats,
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
  planRouteResult,
} from './sweep.js';
import { buildContainmentIndex, type ContainmentIndex } from '@snoopui/core/scanner/containment.js';
import { createStyleIndexer } from '@snoopui/core/styles/provenance.js';
import type {
  AgentMessage,
  ElementDetail,
  MeasuredElement,
} from '@snoopui/core/runtime/protocol.js';
import type { Diagnostic, DiagnosticsFile } from '@snoopui/core/schema/diagnostics.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import { lazyView } from './lazy-view.js';
import { isUsagePath, isDiffPath } from './usage.js';
import {
  CONNECT_HINT_DELAY_MS,
  DETAIL_TIMEOUT_MS,
  detailWaitState,
  reconnectDelay,
} from './stuck.js';
import { Header } from './header.js';
import { Explorer } from './explorer.js';
import { Workspace } from './workspace.js';
import { StorybookHeader, StorybookInspectorPanel, storybookStage } from './stories-panel.js';
import {
  CANVAS_READY_TIMEOUT_MS,
  canRenderStory,
  canvasFailureNotice,
  classifyCanvasLoad,
  isCanvasReadyMessage,
  skippedArgsNotice,
  storiesForComponent,
  storybookFooter,
  storybookSummary,
  storyCanvasUrl,
  type CanvasDocumentInfo,
} from './stories-model.js';
import {
  isolationFooter,
  parseCanvasIsolation,
  type CanvasIsolationResult,
  type IsolationReport,
} from './providers-model.js';
import { Inspector } from './inspector.js';
import { Drawer } from './drawer.js';
import { canvasAvailable, selectDrawerTab, type DrawerTab } from './workspace-layout.js';
import { useCanvasProps } from './use-canvas-props.js';
import { useCompareStates } from './use-compare-states.js';
import { literalDefault, planControls } from './prop-controls-model.js';
import { useScenarios } from './use-scenarios.js';
import { compareTiles } from './states-detect.js';
import { canvasPropsNotice, canvasUrlFor, planCanvasProps, withLayers } from './canvas-props.js';
import { editorLink } from './editor-link.js';
import {
  buildCapabilityReport,
  callSitesFor,
  readPanels,
  renderedInstances,
  safeLocalStorage,
  stepIndex,
  writePanels,
  type CallSite,
  type PanelId,
} from './component-usages.js';
import { nextAgentConnected } from './status.js';
import type {
  ConnectionState,
  RouteResult,
  SweepPhase,
  SweepProgress,
  SweepRuntime,
  ViewMode,
} from './types.js';

// The Usage and Diff pages are separate chunks, fetched when first opened.
const UsagePanel = lazyView(
  () => import('./usage-panel.js').then((m) => m.UsagePanel),
  'the usage map',
);
const DiffPage = lazyView(() => import('./diff-page.js').then((m) => m.DiffPage), 'the diff view');

const CANVAS_PATH = '/__snoop/canvas.html';

const EMPTY_DIAGNOSTICS: readonly Diagnostic[] = [];

const emptyDocument = { querySelectorAll: () => [] as never[] };

const IDLE_SWEEP: SweepProgress = { phase: 'idle', done: 0, total: 0, skipped: [], redirects: {} };

function readIframeRoute(iframe: HTMLIFrameElement | null): string | undefined {
  try {
    const href = iframe?.contentWindow?.location.href;
    return href ? normalizeRoute(href, window.location.origin) : undefined;
  } catch {
    return undefined;
  }
}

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
  const [storybookTab, setStorybookTab] = useState(false);
  const [storyPick, setStoryPick] = useState<string | null>(null);
  // The story whose canvas just failed; it is not picked by default again.
  const [failedStory, setFailedStory] = useState<string | null>(null);
  const [canvasNotice, setCanvasNotice] = useState<string | null>(null);
  const [isolation, setIsolation] = useState<IsolationReport | null>(null);
  const [isolationLoaded, setIsolationLoaded] = useState(false);
  const [canvasResult, setCanvasResult] = useState<CanvasIsolationResult | null>(null);
  const [elements, setElements] = useState<MeasuredElement[]>([]);
  const [detail, setDetail] = useState<ElementDetail | null>(null);
  // Source the agent reported as not rendered, so the panel stops saying "Reading…".
  const [detailMissing, setDetailMissing] = useState<{ src: string; nth?: number } | null>(null);
  const [detailTimedOut, setDetailTimedOut] = useState(false);
  const [connectHintDue, setConnectHintDue] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsFile | null>(null);
  const [styles, setStyles] = useState<StyleIndex | null>(null);
  const [focusSrc, setFocusSrc] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('props');
  const [panels, setPanels] = useState(() => readPanels(safeLocalStorage()));
  const [instanceIndex, setInstanceIndex] = useState(-1);
  const drawerOpen = panels.drawer;
  const setDrawerOpen = useCallback((open: boolean) => {
    setPanels((current) => ({ ...current, drawer: open }));
  }, []);
  const togglePanel = useCallback((id: PanelId) => {
    setPanels((current) => ({ ...current, [id]: !current[id] }));
  }, []);
  const [drawerRequested, setDrawerRequested] = useState<DrawerTab | undefined>(undefined);
  const [testResult, setTestResult] = useState<ComponentTestResult | null>(null);
  const [testsLoading, setTestsLoading] = useState(false);
  const [testsError, setTestsError] = useState<string | null>(null);
  // Accessibility findings for the selected element, computed by the server
  // from its detail (computed colours, axe results) with the project's rule config.
  const [detailFindings, setDetailFindings] = useState<Diagnostic[]>([]);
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
  // Canvas load tracking: the canvas posts `ready` once its document ran. A
  // document that never does is a failed load (see `classifyCanvasLoad`).
  const canvasReadyRef = useRef(false);
  const canvasTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // True while `canvasNotice` is a load-failure notice, which recovery clears.
  const failureNoticeRef = useRef(false);
  // True while the canvas has not reported ready within the timeout. Not a failure.
  const [canvasSlow, setCanvasSlow] = useState(false);
  const activeStoryIdRef = useRef<string | null>(null);
  // Set by a tree click so the next `select` also recentres the preview.
  const pendingReveal = useRef(false);

  // Iframe navigation
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const [iframeRoute, setIframeRoute] = useState<string | undefined>(undefined);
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
    if (iframe?.contentWindow) {
      canvasReadyRef.current = false;
      setCanvasSlow(false);
      iframe.contentWindow.location.reload();
    }
  }, []);

  const clearCanvasTimer = useCallback(() => {
    if (canvasTimerRef.current !== null) clearTimeout(canvasTimerRef.current);
    canvasTimerRef.current = null;
  }, []);

  // A canvas that failed to load falls back to the live app inspector and
  // leaves the Storybook tab, so the user is never stuck on a broken story.
  // Opening Canvas again retries; the failed story is not replayed by default.
  const failCanvas = useCallback(
    (state: 'stale-plugin' | 'load-failed') => {
      clearCanvasTimer();
      setCanvasSlow(false);
      failureNoticeRef.current = true;
      setCanvasNotice(canvasFailureNotice(state));
      setFailedStory(activeStoryIdRef.current);
      setStoryPick(null);
      setStorybookTab(false);
      setViewMode('inspector');
    },
    [clearCanvasTimer],
  );

  const handleIframeLoad = useCallback(() => {
    if (viewModeRef.current === 'canvas') {
      const iframe = iframeRef.current;
      const evaluate = (phase: 'load' | 'timeout') => {
        let doc: CanvasDocumentInfo | null = null;
        try {
          const loaded = iframe?.contentDocument;
          if (loaded) {
            doc = {
              contentType: loaded.contentType,
              text: loaded.body?.textContent?.trim() ?? '',
              hasContent: (loaded.body?.childElementCount ?? 0) > 0,
            };
          }
        } catch {
          // Not readable: a cross-origin document.
        }
        let sameOrigin = false;
        try {
          sameOrigin =
            new URL(iframe?.getAttribute('src') ?? '', window.location.href).origin ===
            window.location.origin;
        } catch {
          // An unparsable src is treated as cross-origin.
        }
        return classifyCanvasLoad({ ready: canvasReadyRef.current, sameOrigin, doc, phase });
      };
      const state = evaluate('load');
      if (state === 'stale-plugin' || state === 'load-failed') {
        failCanvas(state);
      } else if (state === 'pending') {
        clearCanvasTimer();
        canvasTimerRef.current = setTimeout(() => {
          canvasTimerRef.current = null;
          if (viewModeRef.current !== 'canvas') return;
          const final = evaluate('timeout');
          if (final === 'stale-plugin' || final === 'load-failed') failCanvas(final);
          else if (final === 'slow') setCanvasSlow(true);
        }, CANVAS_READY_TIMEOUT_MS);
      }
      return;
    }
    setIframeRoute(readIframeRoute(iframeRef.current));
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
      ...(status.baselinedCount ? { baselinedCount: status.baselinedCount } : {}),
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
    const onMessage = (event: MessageEvent) => {
      const result = parseCanvasIsolation(event.data);
      if (result) setCanvasResult(result);
      if (isCanvasReadyMessage(event.data) && event.source === iframeRef.current?.contentWindow) {
        canvasReadyRef.current = true;
        setCanvasSlow(false);
        if (canvasTimerRef.current !== null) clearTimeout(canvasTimerRef.current);
        canvasTimerRef.current = null;
        // Recovery: a canvas that loaded clears an earlier failure notice.
        if (failureNoticeRef.current) {
          failureNoticeRef.current = false;
          setCanvasNotice(null);
          setFailedStory(null);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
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
        if (!canvasAvailable(sessionInfo)) {
          setViewMode('inspector');
          setCanvasNotice(
            'Isolated canvas is not set up for this app. With Next.js, run snoop init to add the dev-only canvas route. Showing the live app inspector instead.',
          );
        }
        void fetchIsolation()
          .then((report) => {
            if (!cancelled) setIsolation(report);
          })
          .catch(() => undefined)
          .finally(() => {
            if (!cancelled) setIsolationLoaded(true);
          });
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
    writePanels(safeLocalStorage(), panels);
  }, [panels]);

  useEffect(() => {
    viewModeRef.current = viewMode;
    // The last app route must not linger once the canvas replaces the app.
    setIframeRoute(undefined);
    setInstanceIndex(-1);
    // Measurements from the other frame must not leak into the new mode.
    setElements([]);
    elementsRef.current = [];
    setDetail(null);
    setDetailMissing(null);
    setFocusSrc(null);
    lastSelectKey.current = null;
    // Isolate has no control in Canvas mode, so it must not carry over: the
    // canvas agent would receive it on connect with no way to turn it off.
    if (viewMode === 'canvas' && isolateRef.current) {
      isolateRef.current = false;
      setIsolated(false);
      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        sendRelay(socket, { kind: 'isolate', enabled: false });
      }
    }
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
          setAgentConnected((current) => nextAgentConnected(current, message));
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
          setDetailMissing(null);
          break;
        case 'detail-missing':
          setDetailMissing({ src: message.src, nth: message.nth });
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
    let attempt = 0;

    function open(): void {
      setConnection('connecting');
      socket = connectSocket(session?.token ?? '', {
        onOpen() {
          attempt = 0;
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
          retry = setTimeout(open, reconnectDelay(attempt));
          attempt += 1;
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
  }, []);

  const selected = selectedId ? (index?.byId.get(selectedId) ?? null) : null;
  const status = snapshot?.status ?? 'idle';
  const stats = snapshot?.stats;
  const filtered = useMemo(() => (index ? filterNodes(index.nodes, query) : []), [index, query]);
  const deadIds = useMemo(
    () => new Set((snapshot?.manifest.deadComponents ?? []).map((entry) => entry.id)),
    [snapshot],
  );
  // The canvas mounts a component in isolation, so required props and children
  // get placeholders from the scanned props table; otherwise it renders empty.
  const canvasProps = useMemo(
    () => (selected ? planCanvasProps(selected.props, selected.name) : null),
    [selected],
  );
  const propOverrides = useCanvasProps(iframeRef, viewMode === 'canvas', selectedId);
  // A required prop is only missing when no layer supplies it: source defaults,
  // fixtures and live overrides all count, not just the placeholders.
  const propLayers = useMemo(
    () => ({
      defaults: Object.fromEntries(
        (selected?.props ?? [])
          .filter((prop) => literalDefault(prop.defaultValue) !== undefined)
          .map((prop) => [prop.name, true]),
      ),
      fixtures: selectedId ? isolation?.components[selectedId]?.fixtures : undefined,
      overrides: propOverrides.overrides,
    }),
    [selected, selectedId, isolation, propOverrides.overrides],
  );
  const layeredProps = useMemo(
    () => withLayers(canvasProps, propLayers),
    [canvasProps, propLayers],
  );
  const canvasUrl = canvasUrlFor(session?.canvasUrl ?? CANVAS_PATH, selectedId, canvasProps);
  const scenarios = useScenarios(
    session?.token,
    selectedId,
    viewMode === 'canvas',
    propOverrides.overrides,
    propOverrides.replaceAll,
    useMemo(() => planControls(selected?.props), [selected]),
  );
  const compare = useCompareStates(
    selected,
    selectedId ? isolation?.components[selectedId]?.needs : undefined,
  );
  // The Storybook tab renders the selected story through the same canvas: the
  // story's literal args travel in the canvas `props` parameter.
  const storybookActive = storybookTab && viewMode === 'canvas';
  const storyInfo = snapshot?.manifest.storybook;
  const linkedStories = useMemo(
    () => storiesForComponent(storyInfo, selectedId),
    [storyInfo, selectedId],
  );
  const activeStory =
    linkedStories.find((entry) => entry.story.id === storyPick) ??
    linkedStories.find((entry) => canRenderStory(entry.story) && entry.story.id !== failedStory) ??
    linkedStories[0];
  const storyCanvasSrc =
    storybookActive &&
    selectedId &&
    activeStory &&
    canRenderStory(activeStory.story) &&
    // A story that just failed is only replayed when the user picks it again.
    (activeStory.story.id !== failedStory || storyPick === failedStory)
      ? storyCanvasUrl(session?.canvasUrl ?? CANVAS_PATH, selectedId, activeStory.story)
      : null;
  const previewSrc =
    viewMode === 'canvas' ? (storyCanvasSrc ?? canvasUrl) : iframeUrl || (session?.appUrl ?? '');
  activeStoryIdRef.current = storybookActive ? (activeStory?.story.id ?? null) : null;

  // Each new preview document starts not ready; a pending ready timer belongs
  // to the previous document.
  useEffect(() => {
    canvasReadyRef.current = false;
    setCanvasSlow(false);
    clearCanvasTimer();
  }, [previewSrc, viewMode, clearCanvasTimer]);
  useEffect(() => clearCanvasTimer, [clearCanvasTimer]);

  // Picking another component is a fresh start: drop a load-failure notice.
  useEffect(() => {
    if (failureNoticeRef.current) {
      failureNoticeRef.current = false;
      setCanvasNotice(null);
    }
    setFailedStory(null);
  }, [selectedId]);
  // Compare states shows the missing-props note per tile instead of one banner.
  const comparingStates =
    viewMode === 'canvas' &&
    !storybookActive &&
    compare.mode === 'compare' &&
    compare.detection.states.length > 0;
  const propsNotice =
    viewMode === 'canvas' && !comparingStates
      ? storybookActive
        ? activeStory
          ? skippedArgsNotice(activeStory.story)
          : null
        : canvasPropsNotice(layeredProps)
      : null;
  const workspaceNotice = [canvasNotice, propsNotice].filter(Boolean).join(' ') || null;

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

  // The isolation report is resolved against the manifest, so a report fetched
  // before the first scan finished lists no components. Refetch after each scan.
  useEffect(() => {
    if (!session || !scanStamp) return;
    let cancelled = false;
    fetchIsolation()
      .then((report) => {
        if (!cancelled) setIsolation(report);
      })
      .catch(() => {
        // Keep the last report.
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
    const redirects: Record<string, string> = {};
    const committed = new Set<string>();

    const progress = (phase: SweepPhase, current?: string): void => {
      const pending = nextRoutes(queue, visited, settings.maxRoutes).length;
      setSweepProgress({
        phase,
        done: phase === 'running' ? Math.max(0, visited.size - 1) : visited.size,
        total: visited.size + pending,
        ...(current ? { current } : {}),
        skipped: [...skipped],
        redirects: { ...redirects },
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
        const plan = planRouteResult(route, resolved, committed);
        if (plan.redirectedTo) redirects[route] = plan.redirectedTo;
        if (plan.commit && (await commitRoute(plan.target, measured))) committed.add(plan.target);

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

  const selectedDiagnostics = useMemo(() => {
    if (!selected) return [];
    const own = allDiagnostics.filter((d) => diagnosticBelongsTo(selected, d));
    const known = new Set(own.map((d) => d.fingerprint));
    return [...own, ...detailFindings.filter((d) => !known.has(d.fingerprint))];
  }, [selected, allDiagnostics, detailFindings]);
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
  const detailWaiting = selectedSources.length > 0 && !activeDetail;
  // Run the accessibility rules on the selected element's detail. The server
  // applies snoop.config.ts severities and 'off'; nothing is stored.
  useEffect(() => {
    const token = sessionRef.current?.token;
    if (!activeDetail || !token) {
      setDetailFindings([]);
      return;
    }
    let cancelled = false;
    postMeasured(token, readIframeRoute(iframeRef.current) ?? '/', [activeDetail])
      .then((found) => {
        if (!cancelled) setDetailFindings(found.filter((d) => d.code.startsWith('a11y/')));
      })
      .catch(() => {
        if (!cancelled) setDetailFindings([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDetail]);
  useEffect(() => {
    setDetailMissing(null);
  }, [selectionSrcs, instanceIndex]);
  useEffect(() => {
    setDetailTimedOut(false);
    if (!detailWaiting || !agentConnected) return;
    const timer = setTimeout(() => setDetailTimedOut(true), DETAIL_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [detailWaiting, agentConnected, selectionSrcs]);
  useEffect(() => {
    setConnectHintDue(false);
    if (agentConnected) return;
    const timer = setTimeout(() => setConnectHintDue(true), CONNECT_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [agentConnected, viewMode]);
  const detailWait = detailWaitState({
    missing:
      detailMissing !== null &&
      selectionSrcs[0] === detailMissing.src &&
      detailMissing.nth === (instanceIndex >= 0 ? instanceIndex : undefined),
    timedOut: detailTimedOut,
  });
  /** Ask the agent again: re-send the selection, and nudge the preview to report. */
  const retryPreview = useCallback(() => {
    setDetailTimedOut(false);
    setDetailMissing(null);
    setConnectHintDue(false);
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      sendRelay(socket, { kind: 'sync' });
      sendRelay(socket, { kind: 'select', srcs: selectionRef.current });
    }
  }, []);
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
  const parentNames = [...new Set(parents.map((parent) => parent.name))].sort();
  const shownParents = parentNames.slice(0, 3).join(', ');
  const usageLabel =
    `Used in ${usageCount} ${usageCount === 1 ? 'place' : 'places'}` +
    (parentNames.length > 0
      ? ` · Rendered by ${shownParents}${parentNames.length > 3 ? ` +${parentNames.length - 3}` : ''}`
      : '');

  // True when the selected component has measured elements in the current frame
  // (the isolated canvas in canvas mode, the visible route in inspector mode).

  // Normalized route of the app iframe, updated on every iframe load so the
  // Explorer highlight compares like with like (sweep routes are normalized).
  const currentRoute = iframeRoute;
  // Application mode lists configured routes, passively recorded routes, and
  // routes discovered by a sweep, deduplicated and sorted.
  const explorerRoutes = useMemo(() => {
    const origin = window.location.origin;
    const set = new Set<string>(discoveredRoutes);
    for (const route of routeResults.keys()) set.add(route);
    for (const route of session?.sweep?.routes ?? []) {
      const normalized = normalizeRoute(route, origin);
      if (normalized !== undefined) set.add(normalized);
    }
    return [...set].sort();
  }, [discoveredRoutes, routeResults, session]);
  const callSites = useMemo(
    () =>
      selected && snapshot
        ? callSitesFor(snapshot.manifest.usageSites, snapshot.manifest.nodes, selected.id)
        : [],
    [selected, snapshot],
  );
  const instances = useMemo(
    () =>
      selected && containment
        ? renderedInstances(elements, (src) => containment.contains(selected.id, src))
        : [],
    [selected, containment, elements],
  );
  useEffect(() => setInstanceIndex(-1), [selectedId]);
  const stepInstance = useCallback(
    (direction: 1 | -1) => {
      const next = stepIndex(instanceIndex, instances.length, direction);
      setInstanceIndex(next);
      const target = instances[next];
      const socket = socketRef.current;
      if (target && socket && socket.readyState === WebSocket.OPEN) {
        sendRelay(socket, { kind: 'select', srcs: [target.src], reveal: true, nth: next });
      }
    },
    [instanceIndex, instances],
  );
  const siteHref = (site: CallSite): string | null => editorLink(session?.editor, site);
  const capabilityReport = useMemo(
    () =>
      buildCapabilityReport({
        capabilities: session?.capabilities,
        canvas: session ? canvasAvailable(session) : false,
        cssModules: styles?.rules.some((rule) => rule.module) ?? false,
        tailwindInUse: styles?.tailwind ?? false,
      }),
    [session, styles],
  );
  const issueTotal = allDiagnostics.length;
  const drawerTab = selectDrawerTab({
    requested: drawerRequested,
    testsLoading,
    hasTestResult: testResult !== null,
  });
  const openDiagnostics = () => {
    if (drawerOpen && drawerTab === 'diagnostics') {
      setDrawerOpen(false);
      return;
    }
    setDrawerRequested('diagnostics');
    setDrawerOpen(true);
  };
  const openDrawer = (tab: DrawerTab) => {
    setDrawerRequested(tab);
    setDrawerOpen(true);
  };
  const selectedIssues = selectedDiagnostics.length;
  const selectedLine = selected?.loc?.start.line;
  const editorHref = selected
    ? editorLink(session?.editor, {
        file: selected.file,
        line: selectedLine,
        col: selected.loc?.start.col,
      })
    : null;
  const sourceKinds = [...new Set(styleCards.map((card) => sourceLabel(card.source)))];
  const host = window.location.host;
  const basePath = session?.basePath ?? '/ui';
  const limitedIds = useMemo(
    () =>
      new Set(
        Object.entries(isolation?.components ?? {})
          .filter(([, item]) => item.status === 'limited')
          .map(([id]) => id),
      ),
    [isolation],
  );
  const usagePage = isUsagePath(pathname, basePath);
  const diffPage = isDiffPath(pathname, basePath);
  const goTo = (target: string) => {
    window.history.pushState(null, '', target);
    setPathname(window.location.pathname);
  };

  return (
    <div class="app-layout">
      <Header
        host={host}
        basePath={basePath}
        session={session}
        snapshot={snapshot}
        issueTotal={issueTotal}
        usagePage={usagePage}
        diffPage={diffPage}
        connection={connection}
        status={status}
        stats={stats}
        drawerOpen={drawerOpen}
        capabilityReport={capabilityReport}
        openDiagnostics={openDiagnostics}
        goTo={goTo}
      />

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
              scanning={status === 'scanning' || status === 'idle'}
              editor={session?.editor}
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
            <PanelRail
              id="explorer"
              label="Explorer"
              open={panels.explorer}
              onToggle={togglePanel}
            />
            <div class="panel-host" hidden={!panels.explorer}>
              <Explorer
                session={session}
                snapshot={snapshot}
                index={index}
                filtered={filtered}
                query={query}
                setQuery={setQuery}
                refresh={refresh}
                selectedId={selectedId}
                selectComponent={selectComponent}
                collapsed={collapsed}
                toggleCollapsed={toggleCollapsed}
                diagnosticCounts={diagnosticCounts}
                deadIds={deadIds}
                discoveredRoutes={explorerRoutes}
                routeResults={routeResults}
                currentRoute={currentRoute}
                viewMode={viewMode}
                setViewMode={setViewMode}
                navigateIframe={navigateIframe}
                limitedIds={limitedIds}
              />
            </div>

            <Workspace
              session={session}
              viewMode={viewMode}
              setViewMode={setViewMode}
              iframeRef={iframeRef}
              viewportWidth={viewportWidth}
              iframeUrl={iframeUrl}
              setIframeUrl={setIframeUrl}
              iframeHistory={iframeHistory}
              iframeHistoryIndex={iframeHistoryIndex}
              goBack={goBack}
              goForward={goForward}
              refreshIframe={refreshIframe}
              navigateIframe={navigateIframe}
              handleIframeLoad={handleIframeLoad}
              previewSrc={previewSrc}
              isolated={isolated}
              toggleIsolated={toggleIsolated}
              inspectEnabled={inspectEnabled}
              toggleInspect={toggleInspect}
              agentConnected={agentConnected}
              sweepProgress={sweepProgress}
              canvasNotice={workspaceNotice}
              canvasSlow={viewMode === 'canvas' && canvasSlow}
              retryCanvas={refreshIframe}
              showApp={() => setViewMode('inspector')}
              isolation={selectedId ? isolation?.components[selectedId] : undefined}
              scenarios={selectedId && viewMode === 'canvas' ? scenarios : undefined}
              compare={
                selectedId && compare.detection.states.length > 0
                  ? {
                      mode: compare.mode,
                      setMode: compare.setMode,
                      componentId: selectedId,
                      src: canvasUrl,
                      tiles: compareTiles(compare.checked, propOverrides.overrides),
                      unfilled: layeredProps?.unfilled ?? [],
                    }
                  : undefined
              }
              storybook={{
                active: storybookTab,
                select: () => setStorybookTab(true),
                leave: () => setStorybookTab(false),
                header: (
                  <StorybookHeader
                    info={storyInfo}
                    linked={linkedStories}
                    active={activeStory}
                    onPick={setStoryPick}
                    editorHref={
                      activeStory
                        ? editorLink(session?.editor, {
                            file: activeStory.file,
                            line: activeStory.story.loc.start.line,
                            col: activeStory.story.loc.start.col,
                          })
                        : null
                    }
                  />
                ),
                stage: storybookStage(storyInfo, selected, activeStory, () =>
                  setStorybookTab(false),
                ),
              }}
            />

            <div class="panel-host" hidden={!panels.inspector}>
              <Inspector
                storyArgs={storyCanvasSrc && activeStory ? activeStory.story.args : undefined}
                storybookPanel={
                  storybookTab && viewMode === 'canvas' ? (
                    <StorybookInspectorPanel
                      info={storyInfo}
                      nodes={index?.nodes ?? []}
                      selected={selected}
                      active={activeStory}
                      onSelectComponent={selectComponent}
                    />
                  ) : null
                }
                snapshot={snapshot}
                styles={styles}
                selected={selected}
                sourceKinds={sourceKinds}
                usageLabel={usageLabel}
                usageCount={usageCount}
                selectedLine={selectedLine}
                editorHref={editorHref}
                callSites={callSites}
                siteHref={siteHref}
                instances={instances}
                instanceIndex={instanceIndex}
                stepInstance={stepInstance}
                skeleton={skeleton}
                showSkeleton={showSkeleton}
                setShowSkeleton={setShowSkeleton}
                inspectorTab={inspectorTab}
                setInspectorTab={setInspectorTab}
                openDrawer={openDrawer}
                selectedIssues={selectedIssues}
                selectedDiagnostics={selectedDiagnostics}
                activeDetail={activeDetail}
                detail={detail}
                agentConnected={agentConnected}
                connectHintDue={connectHintDue}
                detailWait={detailWait}
                onRetry={retryPreview}
                viewMode={viewMode}
                showBoxModel={showBoxModel}
                setShowBoxModel={setShowBoxModel}
                selectedSources={selectedSources}
                styleCards={styleCards}
                sweptRoutes={sweptRoutes}
                selectionSrcs={selectionSrcs}
                elements={elements}
                socket={socketRef.current}
                handleViewportChange={handleViewportChange}
                viewportWidth={viewportWidth}
                foundationToken={foundationToken}
                tokenList={tokenList}
                tokenFilter={tokenFilter}
                setTokenFilter={setTokenFilter}
                isolation={selectedId ? isolation?.components[selectedId] : undefined}
                isolationLoaded={isolationLoaded}
                canvasResult={
                  canvasResult && canvasResult.component === selectedId ? canvasResult : null
                }
                onUseAppView={() => setViewMode('inspector')}
                propOverrides={propOverrides}
                compare={compare}
                scenarios={selectedId && viewMode === 'canvas' ? scenarios : undefined}
                canvasPlaceholders={canvasProps?.props}
              />
            </div>
            <PanelRail
              id="inspector"
              label="Inspector"
              open={panels.inspector}
              onToggle={togglePanel}
            />
          </main>
          <Drawer
            open={drawerOpen}
            tab={drawerTab}
            setTab={setDrawerRequested}
            onClose={() => setDrawerOpen(false)}
            session={session}
            allDiagnostics={allDiagnostics}
            selected={selected}
            selectedDiagnostics={selectedDiagnostics}
            agentConnected={agentConnected}
            viewMode={viewMode}
            sweepProgress={sweepProgress}
            routeResults={routeResults}
            discoveredRoutes={discoveredRoutes}
            sweptFindings={sweptFindings}
            sweptRoutes={sweptRoutes}
            runSweep={runSweep}
            abortSweep={abortSweep}
            clearSweep={clearSweep}
            testResult={testResult}
            testsLoading={testsLoading}
            testsError={testsError}
            runTests={runTests}
          />
          {(isolation || storybookTab) && (
            <footer class="app-footer" aria-label="Isolation summary">
              {isolation && (
                <span data-testid="isolation-footer">{isolationFooter(isolation.summary)}</span>
              )}
              {storybookTab && viewMode === 'canvas' && (
                <span data-testid="storybook-footer">
                  {isolation ? ' · ' : ''}
                  {storybookFooter(storybookSummary(storyInfo))}
                </span>
              )}
            </footer>
          )}
        </>
      )}
    </div>
  );
}

function PanelRail({
  id,
  label,
  open,
  onToggle,
}: {
  id: PanelId;
  label: string;
  open: boolean;
  onToggle(id: PanelId): void;
}) {
  return (
    <button
      type="button"
      class={`panel-rail panel-rail-${id}`}
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
      title={`${open ? 'Collapse' : 'Expand'} ${label}`}
      onClick={() => onToggle(id)}
    >
      <span aria-hidden="true">
        {open ? (id === 'explorer' ? '‹' : '›') : id === 'explorer' ? '›' : '‹'}
      </span>
    </button>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
