import {
  collectMeasuredElements,
  describeElement,
  findSourceElement,
  isVisible,
} from '@snoopui/core/runtime/measure.js';
import { createOverlay, type Overlay, type OverlayItem } from '@snoopui/core/runtime/overlay.js';
import {
  agentAcceptsCommand,
  compareInstanceRects,
  isDashboardMessage,
  previewFrameFromName,
  type AgentMessage,
  type DashboardMessage,
  type ElementDetail,
  type MeasuredElement,
  type PseudoState,
} from '@snoopui/core/runtime/protocol.js';

const SESSION_ENDPOINT = '/__snoop/session';
const WS_ENDPOINT = '/__snoop/ws';
const MEASURE_DEBOUNCE = 120;
const RECONNECT_DELAY = 2000;

export interface AgentOptions {
  sessionEndpoint?: string;
  websocketEndpoint?: string;
}

/**
 * Start the runtime agent inside the host app.
 *
 * The agent is injected by the Vite plugin in dev mode only. It stays idle
 * until the dashboard asks for measurements, so a dev server without an open
 * dashboard costs one WebSocket and nothing else.
 */
export function startAgent(options: AgentOptions = {}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  void run(options);
}

async function run(options: AgentOptions): Promise<void> {
  const sessionEndpoint = options.sessionEndpoint ?? SESSION_ENDPOINT;
  const websocketEndpoint = options.websocketEndpoint ?? WS_ENDPOINT;

  // Inside the dashboard preview the iframe's name carries its frame id; the
  // same app open in another tab has no id and ignores the dashboard's commands.
  const ownFrame = previewFrameFromName(window.name);
  const state: State = {
    socket: null,
    overlay: null,
    measureEnabled: false,
    inspectEnabled: false,
    selectedSrcs: [],
    selectedNth: undefined,
    hoverSrc: null,
    elements: [],
    reconnectTimer: undefined,
    measureTimer: undefined,
    observer: undefined,
    listening: false,
    isolateEnabled: false,
    axeCore: null,
    axeUnavailable: false,
    axeQueue: Promise.resolve(),
    pseudoStates: new Map(),
  };

  // Intercept console.error to attach to nearest snoop-tagged element
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    originalConsoleError(...args);
    const message = args.map(String).join(' ');
    // Find the nearest element with data-snoop-src
    const target = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    const sourceEl = target?.closest('[data-snoop-src]');
    if (sourceEl) {
      const existing = sourceEl.getAttribute('data-snoop-console-error');
      const combined = existing ? `${existing}\n${message}` : message;
      sourceEl.setAttribute('data-snoop-console-error', combined);
    }
  };

  // Mark error boundaries
  if (typeof window !== 'undefined' && typeof window.ErrorEvent !== 'undefined') {
    window.addEventListener(
      'error',
      (event) => {
        const sourceEl =
          event.target instanceof Element ? event.target.closest('[data-snoop-src]') : null;
        if (sourceEl) {
          sourceEl.setAttribute('data-snoop-error-boundary', 'true');
        }
      },
      true,
    );
  }

  // Inject pseudo-state CSS
  const pseudoStyle = document.createElement('style');
  pseudoStyle.textContent = `
    [data-snoop-pseudo~="hover"]:hover,
    [data-snoop-pseudo~="focus"]:focus,
    [data-snoop-pseudo~="active"]:active,
    [data-snoop-pseudo~="focus-visible"]:focus-visible,
    [data-snoop-pseudo~="focus-within"]:focus-within {
      /* These selectors will match when the pseudo-state is forced via the attribute */
    }
  `;
  document.head.appendChild(pseudoStyle);

  // Lazy-load axe-core on demand from known URL
  async function ensureAxeCore(): Promise<AxeCore | null> {
    if (state.axeCore) return state.axeCore;
    // A failed load is remembered so every selection does not refetch it.
    if (state.axeUnavailable) return null;
    try {
      // Fetch axe-core from known URL and evaluate it
      const response = await fetch('/__snoop/axe-core.js');
      if (!response.ok) {
        state.axeUnavailable = true;
        return null;
      }
      const code = await response.text();
      // The served file is axe-core's browser build, which sets `window.axe`.
      const axeModule = new Function(`${code}\n;return window.axe;`)();
      if (!axeModule) {
        state.axeUnavailable = true;
        return null;
      }
      state.axeCore = axeModule;
      return state.axeCore;
    } catch {
      state.axeUnavailable = true;
      return null;
    }
  }

  function send(message: AgentMessage): void {
    const socket = state.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    socket.send(JSON.stringify({ type: 'relay', payload: { ...message, frame: ownFrame } }));
  }

  function sendElements(): void {
    if (!state.measureEnabled) {
      return;
    }

    const elements = collectMeasuredElements(document, window);
    state.elements = elements;
    send({ kind: 'elements', elements });
  }

  async function sendDetail(src: string, nth?: number): Promise<void> {
    const element = nth === undefined ? findElementBySource(src) : findInstance(src, nth);
    if (!element) {
      send({ kind: 'detail-missing', src, ...(nth === undefined ? {} : { nth }) });
      return;
    }

    const detail = describeElement(element, window);
    if (!detail) {
      send({ kind: 'detail-missing', src, ...(nth === undefined ? {} : { nth }) });
      return;
    }

    // Send the styles right away. axe-core can be slow to load and run, and the
    // dashboard must not wait for it. A second `detail` follows only when axe
    // finds violations.
    send({ kind: 'detail', detail });

    // Run axe-core if available (for a11y/axe rule). Runs are queued because
    // axe rejects a second `run` while one is in progress; without the queue a
    // quick change of selection would silently lose the newer result.
    const isCurrent = () =>
      state.selectedSrcs[0] === src && (nth === undefined || state.selectedNth === nth);
    const run = state.axeQueue.then(async () => {
      // Skip selections that were replaced while waiting for the queue.
      if (!isCurrent()) return;
      const axe = await ensureAxeCore();
      if (!axe) return;
      try {
        const results = await axe.run(element, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'best-practice'] },
          resultTypes: ['violations'],
        });
        // The selection may have moved while axe ran; a stale result would
        // replace the detail of the newer selection.
        if (results.violations.length > 0 && isCurrent()) {
          const withAxe: ElementDetail = { ...detail };
          withAxe.axeViolations = results.violations.map(
            (v: { id: string; description: string; impact: string }) => ({
              id: v.id,
              message: v.description,
              impact: v.impact,
            }),
          );
          send({ kind: 'detail', detail: withAxe });
        }
      } catch {
        // axe errors (for example on a detached element) leave the styles
        // detail as the answer.
      }
    });
    state.axeQueue = run;
    await run;
  }

  function ensureOverlay(): Overlay {
    if (!state.overlay) {
      state.overlay = createOverlay(document);
    }

    return state.overlay;
  }

  function showSelected(srcs: string[]): void {
    const items: OverlayItem[] = [];

    // A component rendered several times produces several elements with the
    // same source, so mark every instance, not just the first.
    for (const [index, src] of srcs.entries()) {
      const picked = index === 0 && state.selectedNth !== undefined;
      const matches = picked ? [findInstance(src, state.selectedNth!)] : findElementsBySource(src);
      for (const element of matches) {
        if (!element) continue;
        const rect = toOverlayRect(element);

        if (rect.width > 0 && rect.height > 0) {
          items.push({ rect, label: src });
        }
      }
    }

    ensureOverlay().showSelected(items);
  }

  function showHover(src: string | null): void {
    const overlay = ensureOverlay();

    if (!src) {
      overlay.showHover(undefined);
      return;
    }

    const element = findElementBySource(src);
    if (!element) {
      overlay.showHover(undefined);
      return;
    }

    overlay.showHover({ rect: toOverlayRect(element), label: src });
  }

  function reveal(src: string, nth?: number): void {
    const element = nth === undefined ? findElementBySource(src) : findInstance(src, nth);
    if (!element) {
      return;
    }

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    element.scrollIntoView({
      block: 'center',
      inline: 'center',
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }

  // The overlay is drawn in viewport coordinates, so it has to follow the page
  // when it scrolls or resizes.
  let refreshFrame = 0;
  function refreshSelected(): void {
    if (refreshFrame !== 0 || state.selectedSrcs.length === 0) {
      return;
    }

    refreshFrame = window.requestAnimationFrame(() => {
      refreshFrame = 0;
      showSelected(state.selectedSrcs);
    });
  }

  window.addEventListener('scroll', refreshSelected, true);
  window.addEventListener('resize', refreshSelected);

  function scheduleMeasure(): void {
    if (state.measureTimer !== undefined) {
      window.clearTimeout(state.measureTimer);
    }

    state.measureTimer = window.setTimeout(() => {
      state.measureTimer = undefined;
      sendElements();
    }, MEASURE_DEBOUNCE);
  }

  function startMeasureListeners(): void {
    if (state.listening) {
      return;
    }

    state.listening = true;
    window.addEventListener('scroll', scheduleMeasure, true);
    window.addEventListener('resize', scheduleMeasure);
    state.observer = new MutationObserver(scheduleMeasure);
    state.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  function stopMeasureListeners(): void {
    if (!state.listening) {
      return;
    }

    state.listening = false;
    window.removeEventListener('scroll', scheduleMeasure, true);
    window.removeEventListener('resize', scheduleMeasure);
    state.observer?.disconnect();
    state.observer = undefined;
  }

  function onClick(event: MouseEvent): void {
    const element = findSourceElement(event.target);
    const src = element?.getAttribute('data-snoop-src');

    if (!src) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    state.selectedSrcs = [src];
    state.selectedNth = undefined;
    showSelected(state.selectedSrcs);
    send({ kind: 'click', src });
  }

  let hoverFrame = 0;

  function onMouseMove(event: MouseEvent): void {
    if (hoverFrame) {
      return;
    }

    const target = event.target;
    hoverFrame = window.requestAnimationFrame(() => {
      hoverFrame = 0;

      const element = findSourceElement(target);
      const src = element?.getAttribute('data-snoop-src') ?? null;

      if (src === state.hoverSrc) {
        return;
      }

      state.hoverSrc = src;
      showHover(src);
      send({ kind: 'hover', src });
    });
  }

  async function handleDashboardMessage(message: DashboardMessage): Promise<void> {
    switch (message.kind) {
      case 'measure': {
        state.measureEnabled = message.enabled;

        if (message.enabled) {
          startMeasureListeners();
          sendElements();
        } else {
          stopMeasureListeners();
        }

        break;
      }

      case 'inspect': {
        state.inspectEnabled = message.enabled;

        if (message.enabled) {
          document.addEventListener('click', onClick, true);
          document.addEventListener('mousemove', onMouseMove, true);
        } else {
          document.removeEventListener('click', onClick, true);
          document.removeEventListener('mousemove', onMouseMove, true);
          state.hoverSrc = null;
          showHover(null);
        }

        break;
      }

      case 'select': {
        state.selectedSrcs = message.srcs;
        state.selectedNth = message.nth;

        const first = message.srcs[0];
        if (first) {
          showSelected(message.srcs);
          await sendDetail(first, message.nth);

          if (message.reveal) {
            reveal(first, message.nth);
          }
        } else {
          ensureOverlay().showSelected([]);
        }

        break;
      }

      case 'isolate': {
        state.isolateEnabled = message.enabled;
        ensureOverlay().setIsolated(message.enabled);

        // Re-measure the selection, then bring it into view.
        showSelected(state.selectedSrcs);

        const first = state.selectedSrcs[0];
        if (message.enabled && first) {
          reveal(first, state.selectedNth);
        }

        break;
      }

      case 'sync': {
        send({ kind: 'ready' });
        sendElements();

        const first = state.selectedSrcs[0];
        if (first) {
          await sendDetail(first, state.selectedNth);
        }

        break;
      }

      case 'pseudo': {
        const { src, pseudo, enabled } = message;
        const element = findElementBySource(src);
        if (!element) {
          break;
        }

        const pseudoSet = state.pseudoStates.get(src) ?? new Set<PseudoState>();
        if (enabled) {
          pseudoSet.add(pseudo);
        } else {
          pseudoSet.delete(pseudo);
        }

        if (pseudoSet.size === 0) {
          state.pseudoStates.delete(src);
        } else {
          state.pseudoStates.set(src, pseudoSet);
        }

        // Apply pseudo-states by adding a data attribute that CSS can target
        const allPseudos = [...pseudoSet];
        if (allPseudos.length > 0) {
          (element as HTMLElement).dataset.snoopPseudo = allPseudos.join(' ');
        } else {
          delete (element as HTMLElement).dataset.snoopPseudo;
        }

        // Re-measure and re-describe to pick up style changes
        sendElements();
        await sendDetail(src);
        break;
      }

      case 'viewport': {
        // Viewport resize is handled by the dashboard via iframe
        // This is a no-op in the agent; the dashboard resizes the iframe
        break;
      }
    }
  }

  async function connect(): Promise<void> {
    // The token is per dev-server session. Fetch it on every (re)connect so a
    // server restart never leaves the agent holding an old one.
    const sessionToken = await fetchToken(sessionEndpoint);
    if (!sessionToken) {
      scheduleReconnect();
      return;
    }

    const url = new URL(websocketEndpoint, window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('token', sessionToken);
    url.searchParams.set('role', 'agent');

    const socket = new WebSocket(url);
    state.socket = socket;

    socket.addEventListener('open', () => {
      send({ kind: 'ready' });
      sendElements();
    });

    socket.addEventListener('message', (event) => {
      let payload: unknown;

      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (
        typeof payload === 'object' &&
        payload !== null &&
        (payload as { type?: unknown }).type === 'relay' &&
        isDashboardMessage((payload as { payload?: unknown }).payload)
      ) {
        const message = (payload as { payload: DashboardMessage }).payload;
        if (agentAcceptsCommand(ownFrame, message.frame)) {
          void handleDashboardMessage(message);
        }
      }
    });

    socket.addEventListener('close', () => {
      state.socket = null;
      scheduleReconnect();
    });
  }

  function scheduleReconnect(): void {
    if (state.reconnectTimer !== undefined) {
      return;
    }

    state.reconnectTimer = window.setTimeout(() => {
      state.reconnectTimer = undefined;
      void connect();
    }, RECONNECT_DELAY);
  }

  void connect();
}

interface State {
  socket: WebSocket | null;
  overlay: Overlay | null;
  measureEnabled: boolean;
  inspectEnabled: boolean;
  selectedSrcs: string[];
  /** Instance index within the first selected source, when one instance is picked. */
  selectedNth: number | undefined;
  hoverSrc: string | null;
  elements: MeasuredElement[];
  reconnectTimer: number | undefined;
  measureTimer: number | undefined;
  observer: MutationObserver | undefined;
  listening: boolean;
  isolateEnabled: boolean;
  axeCore: AxeCore | null;
  /** Set once axe-core failed to load, so the agent stops retrying. */
  axeUnavailable: boolean;
  /**
   * Tail of the axe-core run queue. axe allows one `run` at a time and rejects
   * a concurrent call, so runs for successive selections are chained.
   */
  axeQueue: Promise<void>;
  /** Pseudo-states currently forced on elements. Key is src, value is set of pseudo-states. */
  pseudoStates: Map<string, Set<PseudoState>>;
}

interface AxeCore {
  run: (
    context: Element,
    options: object,
  ) => Promise<{ violations: { id: string; description: string; impact: string }[] }>;
}

async function fetchToken(endpoint: string): Promise<string | undefined> {
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (!response.ok) {
      return undefined;
    }

    const session = (await response.json()) as { token?: unknown };
    return typeof session.token === 'string' ? session.token : undefined;
  } catch {
    return undefined;
  }
}

function findElementBySource(src: string): Element | undefined {
  const elements = document.querySelectorAll('[data-snoop-src]');

  for (const element of elements) {
    if (element.getAttribute('data-snoop-src') === src) {
      return element;
    }
  }

  return undefined;
}

function findElementsBySource(src: string): Element[] {
  return Array.from(document.querySelectorAll('[data-snoop-src]')).filter(
    (element) => element.getAttribute('data-snoop-src') === src,
  );
}

/**
 * The nth rendered instance of a source, in the dashboard's order: visible
 * elements sorted top to bottom, then left to right, on the measured rect.
 */
function findInstance(src: string, nth: number): Element | undefined {
  const rects = new Map<Element, { x: number; y: number }>();
  const visible = findElementsBySource(src).filter((element) => isVisible(element, window));
  for (const element of visible) {
    const rect = toOverlayRect(element);
    rects.set(element, { x: rect.x, y: rect.y });
  }
  visible.sort((a, b) => compareInstanceRects(rects.get(a)!, rects.get(b)!));
  return visible[nth];
}

function toOverlayRect(element: Element): OverlayItem['rect'] {
  const rect = element.getBoundingClientRect();

  return {
    x: round(rect.x),
    y: round(rect.y),
    width: round(rect.width),
    height: round(rect.height),
    top: round(rect.top),
    left: round(rect.left),
    right: round(rect.right),
    bottom: round(rect.bottom),
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
