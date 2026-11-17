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
 * Builds absolute endpoints on 127.0.0.1. The port comes from the agent
 * script's own `src` (the tag injected by `snoop init` is absolute), and falls
 * back to the default port when the script URL is unknown or has no port.
 */
export function resolveAgentEndpoints(scriptSrc?: string | null): AgentEndpoints {
  let port = DEFAULT_SNOOP_PORT;

  if (scriptSrc) {
    try {
      const parsed = Number(new URL(scriptSrc).port);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
        port = parsed;
      }
    } catch {
      // Keep the default port for a relative or malformed script URL.
    }
  }

  const authority = `${SNOOP_HOST}:${port}`;
  return {
    origin: `http://${authority}`,
    session: `http://${authority}/__snoop/session`,
    ws: `ws://${authority}/__snoop/ws`,
  };
}
