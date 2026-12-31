/**
 * Snoop runtime agent entry point for Next.js.
 * This is served by the Snoop server at `/__snoop/agent.js`.
 *
 * The agent connects directly to the Snoop server at 127.0.0.1:PORT
 * using a session token fetched from `/__snoop/session`.
 */

import { resolveAgentEndpoints } from './agent-url.js';
import {
  collectMeasuredElements,
  describeElement,
  findSourceElement,
} from '@snoopui/core/runtime/measure.js';
import { createPseudoController } from '@snoopui/core/runtime/pseudo.js';
import { createOverlay, type Overlay, type OverlayItem } from '@snoopui/core/runtime/overlay.js';
import {
  agentAcceptsCommand,
  isDashboardMessage,
  previewFrameFromName,
  type AgentMessage,
  type DashboardMessage,
  type ElementDetail,
  type MeasuredElement,
} from '@snoopui/core/runtime/protocol.js';

interface AxeCore {
  run: (
    context: Element,
    options: Record<string, unknown>,
  ) => Promise<{ violations: Array<{ id: string; description: string; impact: string }> }>;
}

const _MEASURE_DEBOUNCE = 120;
const _RECONNECT_DELAY = 2000;

interface State {
  socket: WebSocket | null;
  overlay: Overlay | null;
  measureEnabled: boolean;
  inspectEnabled: boolean;
  selectedSrcs: string[];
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
  /** axe allows one `run` at a time, so runs for successive selections are chained. */
  axeQueue: Promise<void>;
}

/**
 * Start the runtime agent inside the host app.
 * This is the entry point served by the Snoop server.
 */
export function startAgent(_options?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  void run(_options ?? {});
}

async function run(_options: Record<string, unknown>): Promise<void> {
  const endpoints = resolveAgentEndpoints(
    (document.currentScript as HTMLScriptElement | null)?.src,
  );
  // Inside the dashboard preview the iframe's name carries its frame id; the
  // same app open in another tab has no id and ignores the dashboard's commands.
  const ownFrame = previewFrameFromName(window.name);
  const state: State = {
    socket: null,
    overlay: null,
    measureEnabled: false,
    inspectEnabled: false,
    selectedSrcs: [],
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
  };

  function send(message: AgentMessage): void {
    const socket = state.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }
    socket.send(JSON.stringify({ type: 'relay', payload: { ...message, frame: ownFrame } }));
  }

  // Forced pseudo-states: one agent-owned stylesheet, rebuilt on each toggle.
  const pseudo = createPseudoController(document, findElementBySource);

  function sendElements(): void {
    // The app may have re-rendered the forced element since the last pass.
    pseudo.apply();
    if (!state.measureEnabled) return;
    const elements = collectMeasuredElements(document, window);
    state.elements = elements;
    send({ kind: 'elements', elements });
  }

  // axe-core is served by the Snoop server, so it is loaded only when an element
  // is selected and never bundled into the app.
  async function ensureAxeCore(): Promise<AxeCore | null> {
    if (state.axeCore) return state.axeCore;
    if (state.axeUnavailable) return null;
    try {
      const response = await fetch(`${endpoints.origin}/__snoop/axe-core.js`);
      if (!response.ok) {
        state.axeUnavailable = true;
        return null;
      }
      const code = await response.text();
      // The served file is axe-core's browser build, which sets `window.axe`.
      const axe = new Function(`${code}\n;return window.axe;`)() as AxeCore | undefined;
      if (!axe) {
        state.axeUnavailable = true;
        return null;
      }
      state.axeCore = axe;
      return axe;
    } catch {
      state.axeUnavailable = true;
      return null;
    }
  }

  function sendDetail(src: string): void {
    const element = findElementBySource(src);
    if (!element) return;
    const detail = describeElement(element, window);
    if (!detail) return;
    // Styles first; a second `detail` follows only when axe finds violations.
    send({ kind: 'detail', detail });

    const isCurrent = () => state.selectedSrcs[0] === src;
    state.axeQueue = state.axeQueue.then(async () => {
      if (!isCurrent()) return;
      const axe = await ensureAxeCore();
      if (!axe) return;
      try {
        const results = await axe.run(element, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'best-practice'] },
          resultTypes: ['violations'],
        });
        if (results.violations.length > 0 && isCurrent()) {
          const withAxe: ElementDetail = {
            ...detail,
            axeViolations: results.violations.map((v) => ({
              id: v.id,
              message: v.description,
              impact: v.impact,
            })),
          };
          send({ kind: 'detail', detail: withAxe });
        }
      } catch {
        // axe errors leave the styles detail as the answer.
      }
    });
  }

  function ensureOverlay(): Overlay {
    if (!state.overlay) {
      state.overlay = createOverlay(document);
    }
    return state.overlay;
  }

  function showSelected(srcs: string[]): void {
    const items: OverlayItem[] = [];
    for (const src of srcs) {
      for (const element of findElementsBySource(src)) {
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

  function reveal(src: string): void {
    const element = findElementBySource(src);
    if (!element) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    element.scrollIntoView({
      block: 'center',
      inline: 'center',
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }

  let refreshFrame = 0;
  function refreshSelected(): void {
    if (refreshFrame !== 0 || state.selectedSrcs.length === 0) return;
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
    }, 120);
  }

  function startMeasureListeners(): void {
    if (state.listening) return;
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
    if (!state.listening) return;
    state.listening = false;
    window.removeEventListener('scroll', scheduleMeasure, true);
    window.removeEventListener('resize', scheduleMeasure);
    state.observer?.disconnect();
    state.observer = undefined;
  }

  function onClick(event: MouseEvent): void {
    const element = findSourceElement(event.target);
    const src = element?.getAttribute('data-snoop-src');
    if (!src) return;
    event.preventDefault();
    event.stopPropagation();
    state.selectedSrcs = [src];
    showSelected(state.selectedSrcs);
    send({ kind: 'click', src });
  }

  let hoverFrame = 0;
  function onMouseMove(event: MouseEvent): void {
    if (hoverFrame) return;
    const target = event.target;
    hoverFrame = window.requestAnimationFrame(() => {
      hoverFrame = 0;
      const element = findSourceElement(target);
      const src = element?.getAttribute('data-snoop-src') ?? null;
      if (src === state.hoverSrc) return;
      state.hoverSrc = src;
      showHover(src);
      send({ kind: 'hover', src });
    });
  }

  function handleDashboardMessage(message: DashboardMessage): void {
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
        // A forced state belongs to the element it was set on.
        if (message.srcs[0] !== state.selectedSrcs[0]) pseudo.clear();
        state.selectedSrcs = message.srcs;
        const first = message.srcs[0];
        if (first) {
          showSelected(message.srcs);
          sendDetail(first);
          if (message.reveal) reveal(first);
        } else {
          ensureOverlay().showSelected([]);
        }
        break;
      }
      case 'isolate': {
        state.isolateEnabled = message.enabled;
        ensureOverlay().setIsolated(message.enabled);
        showSelected(state.selectedSrcs);
        const first = state.selectedSrcs[0];
        if (message.enabled && first) reveal(first);
        break;
      }
      case 'pseudo': {
        if (!findElementBySource(message.src)) break;
        pseudo.toggle(message.src, message.pseudo, message.enabled);
        sendElements();
        sendDetail(message.src);
        break;
      }
      case 'sync': {
        send({ kind: 'ready' });
        sendElements();
        const first = state.selectedSrcs[0];
        if (first) sendDetail(first);
        break;
      }
    }
  }

  async function fetchToken(endpoint: string): Promise<string | undefined> {
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
        mode: 'cors',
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

  async function connect(): Promise<void> {
    const sessionToken = await fetchToken(endpoints.session);
    if (!sessionToken) {
      scheduleReconnect();
      return;
    }

    const url = new URL(endpoints.ws);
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
          handleDashboardMessage(message);
        }
      }
    });

    socket.addEventListener('close', () => {
      state.socket = null;
      scheduleReconnect();
    });
  }

  function scheduleReconnect(): void {
    if (state.reconnectTimer !== undefined) return;
    state.reconnectTimer = window.setTimeout(() => {
      state.reconnectTimer = undefined;
      void connect();
    }, _RECONNECT_DELAY);
  }

  void connect();
}

function findElementBySource(src: string): Element | undefined {
  const elements = document.querySelectorAll('[data-snoop-src]');
  for (const element of elements) {
    if (element.getAttribute('data-snoop-src') === src) return element;
  }
  return undefined;
}

function findElementsBySource(src: string): Element[] {
  return Array.from(document.querySelectorAll('[data-snoop-src]')).filter(
    (element) => element.getAttribute('data-snoop-src') === src,
  );
}

function toOverlayRect(element: Element): OverlayItem['rect'] {
  const rect = element.getBoundingClientRect();
  const round = (v: number) => Math.round(v * 100) / 100;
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

// Auto-start if in browser
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  startAgent();
}
