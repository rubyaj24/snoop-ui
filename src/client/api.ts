import type { IsolationReport } from '@snoopui/core/server/isolation.js';
import type { Manifest } from '@snoopui/core/schema/manifest.js';
import type { ProjectCapabilities } from '@snoopui/core/schema/session.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { Diagnostic, DiagnosticsFile } from '@snoopui/core/schema/diagnostics.js';
import {
  dashboardAcceptsAgent,
  isAgentMessage,
  PREVIEW_FRAME_PREFIX,
  type AgentMessage,
  type DashboardMessage,
  type MeasuredElement,
  type RelayEnvelope,
} from '@snoopui/core/runtime/protocol.js';

const API_PREFIX = '/__snoop';

function createFrameId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID needs a secure context; a dashboard opened over a LAN address is not one.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Identifies this dashboard's preview iframe. Commands are addressed to it and
 * agent messages from any other frame (the same app in another tab, or a
 * second dashboard's preview) are ignored, so they cannot race this one.
 */
export const PREVIEW_FRAME_ID = createFrameId();

/** `name` for the preview iframe; the agent inside reads it as `window.name`. */
export const PREVIEW_FRAME_NAME = `${PREVIEW_FRAME_PREFIX}${PREVIEW_FRAME_ID}`;

export type ScanStatus = 'idle' | 'scanning' | 'ready' | 'error';

export interface ScanStats {
  files: number;
  parsedFiles: number;
  cachedFiles: number;
  components: number;
  edges: number;
  errors: number;
}

export interface ScanSnapshot {
  status: ScanStatus;
  manifest: Manifest;
  diagnostics: DiagnosticsFile;
  stats?: ScanStats;
  error?: string;
  updatedAt: number;
  /** Findings hidden by the baseline. `diagnostics` excludes them. */
  baselinedCount?: number;
}

export interface ScanStatusInfo {
  status: ScanStatus;
  stats?: ScanStats;
  error?: string;
  updatedAt: number;
  baselinedCount?: number;
}

export interface SessionInfo {
  token: string;
  basePath: string;
  appUrl: string;
  /** Whether the current adapter serves the isolated component canvas. */
  canvas?: boolean;
  /** An isolated canvas the app serves itself (Next.js dev-only route); used instead of the Vite canvas. */
  canvasUrl?: string;
  /** Detected framework, versions, and test runner of the host project. */
  capabilities?: ProjectCapabilities;
  /** Optional editor link template, for example `vscode://file/{file}:{line}:{col}`. */
  editor?: string;
  /** Route sweep settings from `snoop.config.ts`, with defaults applied. */
  sweep?: SweepSettings;
}

export interface SweepSettings {
  routes: string[];
  maxRoutes: number;
  settleMs: number;
}

export const DEFAULT_SWEEP: SweepSettings = { routes: [], maxRoutes: 20, settleMs: 800 };

export interface ComponentTest {
  name: string;
  file: string | undefined;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number | undefined;
  message: string | undefined;
}

export interface ComponentTestResult {
  componentId: string;
  file: string;
  diagnostics: Diagnostic[];
  runner: 'vitest' | 'jest' | null;
  runnerError: string | undefined;
  files: string[];
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  tests: ComponentTest[];
}

export interface SocketHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onSnapshot?: (snapshot: ScanSnapshot) => void;
  onRelay?: (message: AgentMessage) => void;
}

/** Default limit for a Snoop API request. */
export const REQUEST_TIMEOUT_MS = 15_000;
/** The tests endpoint runs the project's test runner, so it gets longer. */
export const TESTS_TIMEOUT_MS = 300_000;

/**
 * `fetch` that gives up after `timeoutMs`, so a stalled dev server cannot leave
 * the dashboard waiting forever. A timeout rejects with a plain-language error.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new Error(
        `Snoop did not answer within ${Math.round(timeoutMs / 1000)} seconds. Check that the dev server is still running, then retry.`,
        { cause: error },
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetchWithTimeout(path, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Snoop API request failed: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

export function fetchSession(): Promise<SessionInfo> {
  return fetchJson<SessionInfo>(`${API_PREFIX}/session`);
}

export function fetchIsolation(): Promise<IsolationReport> {
  return fetchJson<IsolationReport>(`${API_PREFIX}/isolation`);
}

export function fetchManifest(): Promise<Manifest> {
  return fetchJson<Manifest>(`${API_PREFIX}/manifest`);
}

export function fetchStyles(): Promise<StyleIndex> {
  return fetchJson<StyleIndex>(`${API_PREFIX}/styles`);
}

export interface DiagnosticsResponse extends DiagnosticsFile {
  baselinedCount?: number;
}

export function fetchDiagnostics(): Promise<DiagnosticsResponse> {
  return fetchJson<DiagnosticsResponse>(`${API_PREFIX}/diagnostics`);
}

export function fetchStatus(): Promise<ScanStatusInfo> {
  return fetchJson<ScanStatusInfo>(`${API_PREFIX}/status`);
}

/**
 * Run the measured rules over one route's elements on the server. The endpoint
 * only computes: nothing is written and the result is not added to the manifest.
 */
export async function postMeasured(
  token: string,
  route: string,
  elements: readonly MeasuredElement[],
): Promise<Diagnostic[]> {
  const response = await fetchWithTimeout(`${API_PREFIX}/measured`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-snoop-token': token,
    },
    body: JSON.stringify({ route, elements }),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Snoop API request failed: ${response.status} ${response.statusText}`);
  }

  const body = (await response.json()) as { diagnostics?: Diagnostic[] };
  return Array.isArray(body.diagnostics) ? body.diagnostics : [];
}

/**
 * Run Snoop diagnostics plus the project's Vitest/Jest tests for one component.
 */
export async function fetchComponentTests(
  token: string,
  componentId: string,
): Promise<ComponentTestResult> {
  const url = new URL(`${API_PREFIX}/tests`, window.location.href);
  url.searchParams.set('component', componentId);
  const response = await fetchWithTimeout(
    url,
    {
      headers: { Accept: 'application/json', 'x-snoop-token': token },
      cache: 'no-store',
    },
    TESTS_TIMEOUT_MS,
  );

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Snoop API request failed: ${response.status}`);
  }

  return (await response.json()) as ComponentTestResult;
}

/**
 * Open the read-only bridge. The socket pushes a full snapshot on connect and
 * after every scan; the dashboard keeps the last snapshot it saw.
 */
export function connectSocket(token: string, handlers: SocketHandlers): WebSocket {
  const url = new URL(`${API_PREFIX}/ws`, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('token', token);
  url.searchParams.set('role', 'dashboard');

  const socket = new WebSocket(url);

  socket.addEventListener('open', () => {
    handlers.onOpen?.();
  });

  socket.addEventListener('close', () => {
    handlers.onClose?.();
  });

  socket.addEventListener('message', (event) => {
    const message = parseMessage(event.data);

    if (!message) {
      return;
    }

    if (message.kind === 'snapshot') {
      handlers.onSnapshot?.(message.snapshot);
      return;
    }

    if (dashboardAcceptsAgent(PREVIEW_FRAME_ID, message.payload.frame)) {
      handlers.onRelay?.(message.payload);
    }
  });

  return socket;
}

export function requestRefresh(socket: WebSocket): void {
  socket.send(JSON.stringify({ type: 'refresh' }));
}

export function sendRelay(socket: WebSocket, payload: DashboardMessage): void {
  const envelope: RelayEnvelope = {
    type: 'relay',
    payload: { ...payload, frame: PREVIEW_FRAME_ID },
  };
  socket.send(JSON.stringify(envelope));
}

type ParsedMessage =
  { kind: 'snapshot'; snapshot: ScanSnapshot } | { kind: 'relay'; payload: AgentMessage };

function parseMessage(data: unknown): ParsedMessage | undefined {
  if (typeof data !== 'string') {
    return undefined;
  }

  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return undefined;
  }

  if (!isRecord(value)) {
    return undefined;
  }

  if (value.type === 'snapshot' && isRecord(value.snapshot)) {
    const snapshot = value.snapshot;

    if (
      typeof snapshot.status !== 'string' ||
      typeof snapshot.updatedAt !== 'number' ||
      !isRecord(snapshot.manifest) ||
      !isRecord(snapshot.diagnostics)
    ) {
      return undefined;
    }

    return { kind: 'snapshot', snapshot: snapshot as unknown as ScanSnapshot };
  }

  if (value.type === 'relay' && isRecord(value.payload) && isAgentMessage(value.payload)) {
    return { kind: 'relay', payload: value.payload };
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
