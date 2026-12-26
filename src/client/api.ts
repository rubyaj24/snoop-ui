import type { Manifest } from '@snoopui/core/schema/manifest.js';
import type { ProjectCapabilities } from '@snoopui/core/schema/session.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { Diagnostic, DiagnosticsFile } from '@snoopui/core/schema/diagnostics.js';
import {
  isAgentMessage,
  type AgentMessage,
  type DashboardMessage,
  type MeasuredElement,
  type RelayEnvelope,
} from '@snoopui/core/runtime/protocol.js';

const API_PREFIX = '/__snoop';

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
}

export interface ScanStatusInfo {
  status: ScanStatus;
  stats?: ScanStats;
  error?: string;
  updatedAt: number;
}

export interface SessionInfo {
  token: string;
  basePath: string;
  appUrl: string;
  /** Whether the current adapter serves the isolated component canvas. */
  canvas?: boolean;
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

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, {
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

export function fetchManifest(): Promise<Manifest> {
  return fetchJson<Manifest>(`${API_PREFIX}/manifest`);
}

export function fetchStyles(): Promise<StyleIndex> {
  return fetchJson<StyleIndex>(`${API_PREFIX}/styles`);
}

export function fetchDiagnostics(): Promise<DiagnosticsFile> {
  return fetchJson<DiagnosticsFile>(`${API_PREFIX}/diagnostics`);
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
  const response = await fetch(`${API_PREFIX}/measured`, {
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
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'x-snoop-token': token },
    cache: 'no-store',
  });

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

    handlers.onRelay?.(message.payload);
  });

  return socket;
}

export function requestRefresh(socket: WebSocket): void {
  socket.send(JSON.stringify({ type: 'refresh' }));
}

export function sendRelay(socket: WebSocket, payload: DashboardMessage): void {
  const envelope: RelayEnvelope = { type: 'relay', payload };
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
