import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { parseRole, type BridgeRole } from '../runtime/protocol.js';
import { createOriginSet, normalizeOrigin } from './origins.js';
import type { ScanService, ScanSnapshot } from './service.js';

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

export interface SnoopWebSocketOptions {
  service: ScanService;
  path?: string;
  /**
   * Extra exact origins allowed to open a socket, for example the host app's
   * origin when the bridge runs on its own port. The server's own origin is
   * always allowed.
   */
  allowedOrigins?: readonly string[];
}

export interface SnoopWebSocketBridge {
  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** Number of runtime agents currently connected. */
  agentCount(): number;
  close(): void;
}

interface ClientMessage {
  type?: unknown;
  payload?: unknown;
}

interface ClientState {
  role: BridgeRole;
  /**
   * The preview frame an agent reported in its relays, or null outside a
   * dashboard preview. Unknown until the agent's first relay.
   */
  frame?: string | null;
}

const DEFAULT_PATH = '/__snoop/ws';

/**
 * Read-only WebSocket bridge.
 *
 * It validates the origin and the per-session token, sends the current
 * snapshot on connect, pushes every scan update, and relays messages between
 * the dashboard and the runtime agents. The bridge never inspects a relayed
 * payload.
 */
export function createSnoopWebSocket(options: SnoopWebSocketOptions): SnoopWebSocketBridge {
  const path = options.path ?? DEFAULT_PATH;
  const { service } = options;
  const allowedOrigins = createOriginSet(options.allowedOrigins);
  // The largest legitimate message is an elements frame (the HTTP route caps a
  // sweep at 5000 elements in 2 MB); a larger frame is refused, not buffered.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const clients = new Map<WebSocket, ClientState>();
  const unsubscribe = service.subscribe((snapshot) => broadcast(snapshot));

  function broadcast(snapshot: ScanSnapshot): void {
    const payload = JSON.stringify({ type: 'snapshot', snapshot });

    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  function relay(from: BridgeRole, payload: unknown): void {
    if (typeof payload !== 'object' || payload === null) {
      return;
    }

    const target: BridgeRole = from === 'agent' ? 'dashboard' : 'agent';
    const message = JSON.stringify({ type: 'relay', payload });

    for (const [client, state] of clients) {
      if (state.role === target && client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  function agentCount(): number {
    let count = 0;

    for (const state of clients.values()) {
      if (state.role === 'agent') {
        count += 1;
      }
    }

    return count;
  }

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = parseUrl(req);

    if (!url || url.pathname !== path) {
      return;
    }

    if (!isAllowedOrigin(req, allowedOrigins)) {
      reject(socket, 403, 'Forbidden');
      return;
    }

    if (url.searchParams.get('token') !== service.token) {
      reject(socket, 401, 'Unauthorized');
      return;
    }

    const role = parseRole(url.searchParams.get('role'));

    wss.handleUpgrade(req, socket, head, (client) => {
      clients.set(client, { role });
      wss.emit('connection', client, req);
    });
  }

  wss.on('connection', (client) => {
    client.send(JSON.stringify({ type: 'snapshot', snapshot: service.getSnapshot() }));

    const state = clients.get(client);
    if (state?.role === 'agent') {
      relay('agent', { kind: 'presence', connected: true });
    }

    client.on('message', (data) => {
      let message: ClientMessage;

      try {
        message = JSON.parse(data.toString()) as ClientMessage;
      } catch {
        return;
      }

      const state = clients.get(client);

      if (message.type === 'ping') {
        client.send(JSON.stringify({ type: 'pong' }));
      } else if (message.type === 'refresh') {
        if (state?.role === 'dashboard') {
          void service.refresh();
        }
      } else if (message.type === 'relay') {
        if (state) {
          if (state.role === 'agent') {
            const frame = (message.payload as { frame?: unknown } | null)?.frame;
            if (typeof frame === 'string' || frame === null) state.frame = frame;
          }
          relay(state.role, message.payload);
        }
      } else if (message.type === 'ready') {
        // Agents are counted from the accepted upgrade; tell the dashboard
        // this one is live.
        if (state?.role === 'agent') {
          relay('agent', { kind: 'presence', connected: true });
        }
      }
    });

    client.on('close', () => {
      const previous = clients.get(client);
      clients.delete(client);

      if (previous?.role === 'agent') {
        // Tell the dashboard whose preview went away, so a dashboard does not
        // keep showing its app as connected while some other agent (another
        // tab, another dashboard) stays open.
        if (typeof previous.frame === 'string') {
          relay('agent', { kind: 'presence', connected: false, frame: previous.frame });
        }
        if (agentCount() === 0) {
          relay('agent', { kind: 'presence', connected: false });
        }
      }
    });
  });

  return {
    handleUpgrade,
    agentCount,
    close() {
      unsubscribe();

      for (const client of wss.clients) {
        client.terminate();
      }

      clients.clear();
      wss.close();
    },
  };
}

function parseUrl(req: IncomingMessage): URL | undefined {
  try {
    return new URL(req.url ?? '/', 'http://snoop.local');
  } catch {
    return undefined;
  }
}

function isAllowedOrigin(req: IncomingMessage, allowed: ReadonlySet<string>): boolean {
  const origin = req.headers.origin;

  // Non-browser clients omit Origin. Browsers always send it, so reject a
  // mismatched one instead of trusting a web page opened on another site.
  if (!origin) {
    return true;
  }

  const normalized = normalizeOrigin(origin);
  if (normalized && allowed.has(normalized)) {
    return true;
  }

  const host = req.headers.host;
  if (!host) {
    return false;
  }

  try {
    const parsed = new URL(origin);
    return parsed.host === host && (parsed.protocol === 'http:' || parsed.protocol === 'https:');
  } catch {
    return false;
  }
}

function reject(socket: Duplex, statusCode: number, message: string): void {
  socket.write(`HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}
