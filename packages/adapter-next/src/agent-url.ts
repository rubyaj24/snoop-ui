/**
 * Browser-safe helpers that locate the Snoop server from the agent script.
 * No Node built-ins here: this file is bundled into the runtime agent.
 */

export const DEFAULT_SNOOP_PORT = 4123;
export const SNOOP_HOST = '127.0.0.1';

export interface AgentEndpoints {
  origin: string;
  session: string;
  ws: string;
}

/**
 * Builds the session and WebSocket endpoints from the agent script's own URL
 * (`import.meta.url`). A same-origin tag (`/__snoop/agent.js`) keeps everything
 * on the app origin; an absolute tag (`http://127.0.0.1:4123/__snoop/agent.js`)
 * points at that server, as before. Falls back to 127.0.0.1 on the default port
 * when the URL is unknown, malformed, or not http(s).
 */
export function resolveAgentEndpoints(scriptSrc?: string | null): AgentEndpoints {
  if (scriptSrc) {
    try {
      const url = new URL(scriptSrc);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        const wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        return {
          origin: url.origin,
          session: `${url.origin}/__snoop/session`,
          ws: `${wsProtocol}//${url.host}/__snoop/ws`,
        };
      }
    } catch {
      // Fall through to the default for a relative or malformed script URL.
    }
  }

  const authority = `${SNOOP_HOST}:${DEFAULT_SNOOP_PORT}`;
  return {
    origin: `http://${authority}`,
    session: `http://${authority}/__snoop/session`,
    ws: `ws://${authority}/__snoop/ws`,
  };
}
