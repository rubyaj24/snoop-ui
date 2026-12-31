import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { parseMeasuredPayload } from '../runtime/protocol.js';
import type { SweepConfig } from '../schema/config.js';
import type { Framework } from '../schema/session.js';
import { detectCapabilities } from './capabilities.js';
import type { ScanService } from './service.js';
import { runComponentTests } from './tests.js';

export type NextFunction = (error?: unknown) => void;
export type SnoopMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: NextFunction,
) => void;

export interface SnoopMiddlewareOptions {
  service: Pick<
    ScanService,
    | 'getSnapshot'
    | 'getStyles'
    | 'getDiagnostics'
    | 'token'
    | 'getVisibleDiagnostics'
    | 'getBaselinedCount'
  > &
    Partial<Pick<ScanService, 'getMeasuredDiagnostics'>>;
  /** Directory containing the built dashboard (`index.html` plus assets). */
  clientDir: string;
  /** Project root used to locate the local Vitest/Jest runner and test files. */
  root?: string;
  /** Host framework, reported in the session capabilities. Defaults to `unknown`. */
  framework?: Framework;
  /** Whether the adapter serves the isolated component canvas. */
  canvas?: boolean;
  basePath?: string;
  appUrl?: string;
  /** Optional editor link template, for example `vscode://file/{file}:{line}:{col}`. */
  editor?: string;
  /** Route sweep settings exposed through `/__snoop/session`. Defaults apply when omitted. */
  sweep?: SweepConfig;
  /** Optional source of the number of connected runtime agents. */
  agents?: { agentCount(): number };
  /** Optional path to the built agent.js file (for Next.js adapter). */
  agentFile?: string;
  /** Optional path to axe-core's browser build, served as `/__snoop/axe-core.js`. */
  axeFile?: string;
  /**
   * Exact origins (for example the host app) allowed to read `/__snoop/session`
   * and `/__snoop/agent.js` cross-origin. No wildcard is ever sent.
   */
  allowedOrigins?: readonly string[];
  /** The host:port the Snoop server is bound to (e.g. '127.0.0.1:4123'). Used for DNS rebinding protection. */
  serverHost?: string;
}

export const API_PREFIX = '/__snoop';
const MEASURED_PATH = `${API_PREFIX}/measured`;
const TESTS_PATH = `${API_PREFIX}/tests`;
const MAX_MEASURED_BODY_BYTES = 2 * 1024 * 1024;
const DEFAULT_SWEEP: SweepConfig = { routes: [], maxRoutes: 20, settleMs: 800 };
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

    if (pathname === basePath || pathname === `${basePath}/`) {
      serveIndexHtml(res, req, clientDir);
      return;
    }

    if (pathname === `${basePath}/usage`) {
      serveIndexHtml(res, req, clientDir);
      return;
    }

    if (pathname.startsWith(`${API_PREFIX}/`)) {
      switch (pathname) {
        case `${API_PREFIX}/session`: {
          const _snapshot = options.service.getSnapshot();
          const capabilities = detectCapabilities(
            options.root ?? process.cwd(),
            options.framework ?? 'unknown',
          );
          sendJson(res, req, 200, {
            token: options.service.token,
            basePath,
            appUrl,
            canvas: options.canvas ?? false,
            sweep: options.sweep ?? DEFAULT_SWEEP,
            capabilities,
          });
          return;
        }
        case `${API_PREFIX}/manifest`:
          sendJson(res, req, 200, options.service.getSnapshot().manifest);
          return;
        case `${API_PREFIX}/styles`:
          sendJson(res, req, 200, options.service.getStyles());
          return;
        case `${API_PREFIX}/diagnostics`:
          // Serve baselined (visible) diagnostics by default
          sendJson(res, req, 200, {
            version: 1,
            diagnostics: options.service.getVisibleDiagnostics(),
            baselinedCount: options.service.getBaselinedCount(),
          });
          return;
        case `${API_PREFIX}/status`: {
          const _snapshot = options.service.getSnapshot();
          sendJson(res, req, 200, {
            status: snapshot.status,
            ...(snapshot.stats ? { stats: snapshot.stats } : {}),
            ...(snapshot.error ? { error: snapshot.error } : {}),
            ...(options.agents ? { agents: options.agents.agentCount() } : {}),
            updatedAt: snapshot.updatedAt,
            baselinedCount: snapshot.baselinedCount,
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
        case `${API_PREFIX}/axe-core.js`: {
          if (options.axeFile) {
            void serveAgentFile(res, req, options.axeFile);
            return;
          }
          sendJson(res, req, 404, { error: 'axe-core not available' });
          return;
        }
        case `${MEASURED_PATH}`:
          void handleMeasured(req, res, options.service);
          return;
        case `${TESTS_PATH}`:
          void handleComponentTests(req, res, options);
          return;
        default:
          break;
      }

      if (pathname.startsWith(`${API_PREFIX}/assets/`)) {
        void serveClientAsset(res, req, clientDir, pathname);
        return;
      }

      sendJson(res, req, 404, { error: 'Not found' });
    }
  };
}

export function normalizeBasePath(basePath: string): string {
  if (!basePath.startsWith('/')) basePath = `/${basePath}`;
  if (basePath.endsWith('/') && basePath.length > 1) basePath = basePath.slice(0, -1);
  return basePath;
}

function matchesBasePath(pathname: string, basePath: string): boolean {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

function isApiPath(pathname: string): boolean {
  return pathname.startsWith('/__snoop/');
}

function isAllowedHost(host: string | undefined, serverHost: string): boolean {
  if (!host) return false;
  const [serverHostname] = serverHost.split(':');
  const [hostname] = host.split(':');
  return hostname === serverHostname || hostname === 'localhost';
}

async function serveIndexHtml(
  res: ServerResponse,
  _req: IncomingMessage,
  clientDir: string,
): Promise<void> {
  try {
    const html = await readFile(join(clientDir, 'index.html'), 'utf8');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(html);
  } catch {
    res.statusCode = 404;
    res.end('Dashboard not built');
  }
}

async function serveClientAsset(
  res: ServerResponse,
  _req: IncomingMessage,
  clientDir: string,
  pathname: string,
): Promise<void> {
  try {
    const assetPath = join(clientDir, pathname.replace('/__snoop/assets/', ''));
    const content = await readFile(assetPath);
    const ext = extname(assetPath);
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME_TYPES.get(ext) ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.end(content);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}

async function serveAgentFile(
  res: ServerResponse,
  _req: IncomingMessage,
  agentFile: string,
): Promise<void> {
  try {
    const content = await readFile(agentFile);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(content);
  } catch {
    res.statusCode = 404;
    res.end('Agent not found');
  }
}

async function handleComponentTests(
  req: IncomingMessage,
  res: ServerResponse,
  options: SnoopMiddlewareOptions,
): Promise<void> {
  const origin = req.headers.origin;
  if (origin !== undefined && !isSameHostOrigin(origin, req.headers.host)) {
    sendJson(res, req, 403, { error: 'Cross-origin requests are not allowed' });
    return;
  }

  const token = req.headers['x-snoop-token'];
  if (typeof token !== 'string' || token !== options.service.token) {
    sendJson(res, req, 401, { error: 'Missing or invalid session token' });
    return;
  }

  let componentId: string | undefined;
  try {
    componentId =
      new URL(req.url ?? '/', 'http://snoop.local').searchParams.get('component') ?? undefined;
  } catch {
    sendJson(res, req, 400, { error: 'Bad request' });
    return;
  }

  const node = options.service
    .getSnapshot()
    .manifest.nodes.find((entry) => entry.id === componentId);
  if (!node) {
    sendJson(res, req, 404, { error: 'Component not found' });
    return;
  }

  // Use baselined diagnostics for the component
  const diagnostics = options.service
    .getVisibleDiagnostics()
    .filter((diagnostic) => diagnostic.file === node.file);

  if (!options.root) {
    sendJson(res, req, 501, {
      componentId: node.id,
      file: node.file,
      diagnostics,
      runner: null,
      runnerError: 'Project root is not configured for component tests.',
      files: [],
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      tests: [],
    });
    return;
  }

  const result = await runComponentTests({
    root: options.root,
    componentFile: node.file,
    componentName: node.name,
  });

  sendJson(res, req, 200, {
    componentId: node.id,
    file: node.file,
    diagnostics,
    ...result,
  });
}

async function handleMeasured(
  req: IncomingMessage,
  res: ServerResponse,
  service: SnoopMiddlewareOptions['service'],
): Promise<void> {
  const origin = req.headers.origin;
  if (origin !== undefined && !isSameHostOrigin(origin, req.headers.host)) {
    sendJson(res, req, 403, { error: 'Cross-origin requests are not allowed' });
    return;
  }

  const token = req.headers['x-snoop-token'];
  if (typeof token !== 'string' || token !== service.token) {
    sendJson(res, req, 401, { error: 'Missing or invalid session token' });
    return;
  }

  const contentType = req.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(\s*;|$)/i.test(contentType.trim())) {
    sendJson(res, req, 415, { error: 'Content-Type must be application/json' });
    return;
  }

  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_MEASURED_BODY_BYTES) {
    sendJson(res, req, 413, { error: 'Request body too large' });
    return;
  }

  const body = await readLimitedBody(req, MAX_MEASURED_BODY_BYTES);
  if (body === undefined) {
    // Stop reading the oversized upload and close the connection after the 413.
    res.setHeader('Connection', 'close');
    sendJson(res, req, 413, { error: 'Request body too large' });
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    sendJson(res, req, 400, { error: 'Invalid JSON' });
    return;
  }

  const payload = parseMeasuredPayload(parsed);
  if (!payload) {
    sendJson(res, req, 400, { error: 'Invalid measured payload' });
    return;
  }

  if (!service.getMeasuredDiagnostics) {
    sendJson(res, req, 501, { error: 'Measured rules not available' });
    return;
  }

  const diagnostics = service.getMeasuredDiagnostics(payload.elements);
  sendJson(res, req, 200, { route: payload.route, diagnostics });
}

async function readLimitedBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    let received = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxBytes) {
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (received > maxBytes) {
        resolve(undefined);
        return;
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => resolve(undefined));
  });
}

function isSameHostOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host) return false;
  const [serverHostname] = host.split(':');
  try {
    const url = new URL(origin);
    return url.hostname === serverHostname;
  } catch {
    return false;
  }
}

function sendJson(res: ServerResponse, _req: IncomingMessage, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendText(res: ServerResponse, _req: IncomingMessage, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(body);
}
