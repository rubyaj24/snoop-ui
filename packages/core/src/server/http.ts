import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { createOriginSet, normalizeOrigin } from './origins.js';
import type { ScanService } from './service.js';

export type NextFunction = (error?: unknown) => void;
export type SnoopMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: NextFunction,
) => void;

export interface SnoopMiddlewareOptions {
  service: Pick<ScanService, 'getSnapshot' | 'getStyles' | 'getDiagnostics' | 'token'>;
  /** Directory containing the built dashboard (`index.html` plus assets). */
  clientDir: string;
  basePath?: string;
  appUrl?: string;
  /** Optional editor link template, for example `vscode://file/{file}:{line}:{col}`. */
  editor?: string;
  /** Optional source of the number of connected runtime agents. */
  agents?: { agentCount(): number };
  /** Optional path to the built agent.js file (for Next.js adapter). */
  agentFile?: string;
  /**
   * Exact origins (for example the host app) allowed to read `/__snoop/session`
   * and `/__snoop/agent.js` cross-origin. No wildcard is ever sent.
   */
  allowedOrigins?: readonly string[];
  /** The host:port the Snoop server is bound to (e.g. '127.0.0.1:4123'). Used for DNS rebinding protection. */
  serverHost?: string;
}

const API_PREFIX = '/__snoop';
const MIME_TYPES = new Map<string, string>([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

/**
 * Connect-style middleware for the Vite dev server. It serves the dashboard at
 * `basePath`, the read-only manifest API under `/__snoop`, and falls through for
 * every other route so the host app keeps working.
 */
export function createSnoopMiddleware(options: SnoopMiddlewareOptions): SnoopMiddleware {
  const basePath = normalizeBasePath(options.basePath ?? '/ui');
  const appUrl = options.appUrl ?? '/';
  const clientDir = resolve(options.clientDir);
  const allowedOrigins = createOriginSet(options.allowedOrigins);
  // Default to the standard Snoop server binding.
  const serverHost = options.serverHost ?? '127.0.0.1:4123';

  return (req, res, next) => {
    let pathname: string;
    try {
      pathname = new URL(req.url ?? '/', 'http://snoop.local').pathname;
    } catch {
      sendText(res, req, 400, 'Bad request');
      return;
    }

    if (!isApiPath(pathname) && !matchesBasePath(pathname, basePath)) {
      next();
      return;
    }

    // DNS rebinding protection: validate Host header for all Snoop paths.
    if (!isAllowedHost(req.headers.host, serverHost)) {
      sendJson(res, req, 403, { error: 'Forbidden: invalid Host header' });
      return;
    }

    setSecurityHeaders(res);

    const corsOrigin = allowedCorsOrigin(req, allowedOrigins);
    if (isApiPath(pathname) && corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', corsOrigin);
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS' && isApiPath(pathname)) {
      if (!corsOrigin) {
        sendJson(res, req, 403, { error: 'Origin not allowed' });
        return;
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
      }
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, req, 405, { error: 'Method not allowed' });
      return;
    }

    if (matchesBasePath(pathname, basePath)) {
      void serveIndex(res, req, clientDir);
      return;
    }

    switch (pathname) {
      case `${API_PREFIX}/session`:
        sendJson(res, req, 200, {
          token: options.service.token,
          basePath,
          appUrl,
          ...(options.editor ? { editor: options.editor } : {}),
        });
        return;
      case `${API_PREFIX}/manifest`:
        sendJson(res, req, 200, options.service.getSnapshot().manifest);
        return;
      case `${API_PREFIX}/styles`:
        sendJson(res, req, 200, options.service.getStyles());
        return;
      case `${API_PREFIX}/diagnostics`:
        sendJson(res, req, 200, options.service.getDiagnostics());
        return;
      case `${API_PREFIX}/status`: {
        const snapshot = options.service.getSnapshot();
        sendJson(res, req, 200, {
          status: snapshot.status,
          ...(snapshot.stats ? { stats: snapshot.stats } : {}),
          ...(snapshot.error ? { error: snapshot.error } : {}),
          ...(options.agents ? { agents: options.agents.agentCount() } : {}),
          updatedAt: snapshot.updatedAt,
        });
        return;
      }
      case `${API_PREFIX}/health`:
        sendJson(res, req, 200, { ok: true });
        return;
      case `${API_PREFIX}/ws`:
        sendJson(res, req, 426, { error: 'Upgrade required' });
        return;
      case `${API_PREFIX}/agent.js`: {
        if (options.agentFile) {
          void serveAgentFile(res, req, options.agentFile);
          return;
        }
        sendJson(res, req, 404, { error: 'Agent not available' });
        return;
      }
      default:
        break;
    }

    if (pathname.startsWith(`${API_PREFIX}/assets/`)) {
      void serveClientAsset(res, req, clientDir, pathname);
      return;
    }

    sendJson(res, req, 404, { error: 'Not found' });
  };
}

export function normalizeBasePath(value: string): string {
  const trimmed = value.trim();
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;

  if (withLeadingSlash === '/') {
    return '/';
  }

  return withLeadingSlash.replace(/\/+$/, '');
}

function matchesBasePath(pathname: string, basePath: string): boolean {
  if (basePath === '/') {
    return pathname === '/';
  }

  return pathname === basePath || pathname === `${basePath}/`;
}

function allowedCorsOrigin(req: IncomingMessage, allowed: ReadonlySet<string>): string | undefined {
  const origin = req.headers.origin;
  if (typeof origin !== 'string') return undefined;
  const normalized = normalizeOrigin(origin);
  return normalized && allowed.has(normalized) ? normalized : undefined;
}

/**
 * Validates the Host header against the expected server host to prevent
 * DNS rebinding attacks. The host must exactly match the server's binding
 * (e.g. '127.0.0.1:4123') or be 'localhost:4123'.
 */
function isAllowedHost(host: string | undefined, expectedHost: string): boolean {
  if (!host) return false;
  // Normalize by removing any trailing port if it's the default (80/443),
  // but for our case we always use explicit ports.
  return host === expectedHost || host === `localhost:${expectedHost.split(':')[1]}`;
}

function isApiPath(pathname: string): boolean {
  return pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

async function serveIndex(
  res: ServerResponse,
  req: IncomingMessage,
  clientDir: string,
): Promise<void> {
  const indexPath = join(clientDir, 'index.html');

  try {
    const contents = await readFile(indexPath);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(contents.byteLength));
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch {
    sendText(
      res,
      req,
      503,
      'The Snoop dashboard is not built. Run `pnpm build` in the Snoop package.',
    );
  }
}

async function serveClientAsset(
  res: ServerResponse,
  req: IncomingMessage,
  clientDir: string,
  pathname: string,
): Promise<void> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname.slice(API_PREFIX.length));
  } catch {
    sendJson(res, req, 400, { error: 'Bad request' });
    return;
  }

  if (decoded === '' || decoded === '/') {
    void serveIndex(res, req, clientDir);
    return;
  }

  const relative = normalize(decoded).replace(/^([/\\])+/, '');
  const target = resolve(clientDir, relative);

  if (!isInside(clientDir, target)) {
    sendJson(res, req, 404, { error: 'Not found' });
    return;
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) {
      sendJson(res, req, 404, { error: 'Not found' });
      return;
    }

    const contents = await readFile(target);
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES.get(extname(target)) ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Length', String(contents.byteLength));
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch {
    sendJson(res, req, 404, { error: 'Not found' });
  }
}

async function serveAgentFile(
  res: ServerResponse,
  req: IncomingMessage,
  agentFile: string,
): Promise<void> {
  try {
    const info = await stat(agentFile);
    if (!info.isFile()) {
      sendJson(res, req, 404, { error: 'Agent not found' });
      return;
    }

    const contents = await readFile(agentFile);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Content-Length', String(contents.byteLength));
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch {
    sendJson(res, req, 404, { error: 'Agent not found' });
  }
}

function isInside(root: string, target: string): boolean {
  const normalizedRoot = root.endsWith(sep) ? root : `${root}${sep}`;
  return target === root || target.startsWith(normalizedRoot);
}

function sendJson(
  res: ServerResponse,
  req: IncomingMessage,
  statusCode: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(Buffer.byteLength(payload)));
  res.end(req.method === 'HEAD' ? undefined : payload);
}

function sendText(
  res: ServerResponse,
  req: IncomingMessage,
  statusCode: number,
  message: string,
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(Buffer.byteLength(message)));
  res.end(req.method === 'HEAD' ? undefined : message);
}

export { API_PREFIX };
