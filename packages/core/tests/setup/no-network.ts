import net from 'node:net';

/**
 * Snoop makes no outbound network calls (local-first, no telemetry). Every test
 * worker loads this file, which makes any TCP connection to a non-loopback
 * host throw, so a code path that reaches the network fails its test instead
 * of passing quietly. Local servers, unix sockets and loopback stay allowed.
 */
const LOOPBACK = new Set(['localhost', '::1', '0.0.0.0', '::']);

export function isLoopbackHost(host: string | undefined): boolean {
  if (host === undefined || host === '') return true;
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  return LOOPBACK.has(bare) || /^127\./.test(bare) || bare.startsWith('::ffff:127.');
}

type ConnectArgs = Parameters<net.Socket['connect']>;

function targetOf(args: unknown[]): { host?: string; path?: string } {
  // net.connect() hands Socket#connect a normalized [options, callback] array.
  const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
  if (typeof first === 'object' && first !== null) {
    const options = first as { host?: unknown; path?: unknown };
    return {
      ...(typeof options.host === 'string' ? { host: options.host } : {}),
      ...(typeof options.path === 'string' ? { path: options.path } : {}),
    };
  }
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first };
  return typeof args[1] === 'string' ? { host: args[1] } : {};
}

const originalConnect = net.Socket.prototype.connect;

net.Socket.prototype.connect = function connect(this: net.Socket, ...args: ConnectArgs) {
  const { host, path } = targetOf(args);
  if (path === undefined && !isLoopbackHost(host)) {
    throw new Error(
      `Blocked an outbound connection to ${host} during tests: Snoop must not make network calls.`,
    );
  }
  return originalConnect.apply(this, args);
} as net.Socket['connect'];
