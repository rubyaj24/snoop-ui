import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { z } from 'zod';
import { parseMeasuredPayload } from '../runtime/protocol.js';
import type { IsolationConfig, SweepConfig } from '../schema/config.js';
import type { Framework } from '../schema/session.js';
import { detectCapabilities } from './capabilities.js';
import { resolveIsolation } from './isolation.js';
import { createOriginSet, normalizeOrigin } from './origins.js';
import type { ScanService } from './service.js';
import { SCENARIO_LIMITS } from '../schema/scenario-limits.js';
import { deleteScenarios, readScenarios, unreadableMessage, writeScenarios } from './scenarios.js';
import { resolveStoryArgs } from './stories.js';
import { runComponentTests } from './tests.js';

export type NextFunction = (error?: unknown) => void;
export type SnoopMiddleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: NextFunction,
) => void;

export interface SnoopMiddlewareOptions {
  service: Pick<ScanService, 'getSnapshot' | 'getStyles' | 'getDiagnostics' | 'token'> &
    Partial<Pick<ScanService, 'getMeasuredDiagnostics'>>;
  /** Directory containing the built dashboard (`index.html` plus assets). */
  clientDir: string;
  /** Project root used to locate the local Vitest/Jest runner and test files. */
  root?: string;
  /** Host framework, reported in the session capabilities. Defaults to `unknown`. */
  framework?: Framework;
  /** Whether the adapter serves the isolated component canvas. */
  canvas?: boolean;
  /**
   * URL of an isolated canvas the app itself serves (the Next.js dev-only
   * canvas route). The dashboard loads it with `?component=<id>&props=<json>`.
   */
  canvasUrl?: string;
  basePath?: string;
  appUrl?: string;
  /** Optional editor link template, for example `vscode://file/{file}:{line}:{col}`. */
  editor?: string;
  /** Route sweep settings exposed through `/__snoop/session`. Defaults apply when omitted. */
  sweep?: SweepConfig;
  /** `isolation` from the config. Served, resolved against the manifest, at `/__snoop/isolation`. */
  isolation?: IsolationConfig;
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
  /**
   * Exact `host:port` values the host app may send in `X-Forwarded-Host` when it
   * proxies `/ui` and `/__snoop` to this server (Next.js dev rewrites). When set,
   * a request that carries `X-Forwarded-Host` must match one of them, and the
   * same-origin check for the POST/tests endpoints compares `Origin` to it.
   * Without this option the header is ignored and behavior is unchanged.
   */
  forwardedHosts?: readonly string[];
}

const API_PREFIX = '/__snoop';
const MEASURED_PATH = `${API_PREFIX}/measured`;
const TESTS_PATH = `${API_PREFIX}/tests`;
const STORIES_PATH = `${API_PREFIX}/stories`;
const SCENARIOS_PATH = `${API_PREFIX}/scenarios`;
const StoriesQuerySchema = z.object({
  component: z.string().min(1).max(2048),
  story: z.string().min(1).max(2048),
});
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
  const allowedOrigins = createOriginSet(options.allowedOrigins);
  // Default to the standard Snoop server binding.
  const serverHost = options.serverHost ?? '127.0.0.1:4123';
  const forwardedHosts = options.forwardedHosts ? new Set(options.forwardedHosts) : undefined;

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

    // Behind a proxy the Host header is rewritten to this server, so the check
    // above always passes. The forwarded host must then be an exact known one.
    const forwarded = req.headers['x-forwarded-host'];
    if (
      forwardedHosts &&
      forwarded !== undefined &&
      !(typeof forwarded === 'string' && forwardedHosts.has(forwarded))
    ) {
      sendJson(res, req, 403, { error: 'Forbidden: invalid forwarded host' });
      return;
    }

    setSecurityHeaders(res);

    // Measured and tests endpoints are same-origin only: they never get CORS headers.
    const isMeasured = pathname === MEASURED_PATH;
    const isTests = pathname === TESTS_PATH;
    const isStories = pathname === STORIES_PATH;
    const isScenarios = pathname === SCENARIOS_PATH;
    const isLocalOnly = isMeasured || isTests || isStories || isScenarios;
    const corsOrigin = isLocalOnly ? undefined : allowedCorsOrigin(req, allowedOrigins);
    if (isApiPath(pathname) && corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', corsOrigin);
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS' && isApiPath(pathname)) {
      if (!corsOrigin || isLocalOnly) {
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

    if (isMeasured && req.method === 'POST') {
      void handleMeasured(req, res, options.service, forwardedHosts);
      return;
    }

    if (isTests && req.method === 'GET') {
      void handleComponentTests(req, res, options);
      return;
    }

    if (isStories && (req.method === 'GET' || req.method === 'HEAD')) {
      handleStoryArgs(req, res, options, forwardedHosts);
      return;
    }

    if (isScenarios) {
      const method = req.method ?? 'GET';
      if (['GET', 'HEAD', 'PUT', 'DELETE'].includes(method)) {
        void handleScenarios(req, res, options, forwardedHosts);
      } else {
        res.setHeader('Allow', 'GET, HEAD, PUT, DELETE');
        sendJson(res, req, 405, { error: 'Method not allowed' });
      }
      return;
    }

    if (isMeasured && req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'POST');
      sendJson(res, req, 405, { error: 'Method not allowed' });
      return;
    }

    if ((isTests || isStories) && req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(res, req, 405, { error: 'Method not allowed' });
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
          canvas: options.canvas ?? false,
          ...(options.canvasUrl ? { canvasUrl: options.canvasUrl } : {}),
          ...(options.root
            ? { capabilities: detectCapabilities(options.root, options.framework ?? 'unknown') }
            : {}),
          sweep: options.sweep ?? DEFAULT_SWEEP,
          ...(options.editor ? { editor: options.editor } : {}),
        });
        return;
      case `${API_PREFIX}/manifest`:
        sendJson(res, req, 200, options.service.getSnapshot().manifest);
        return;
      case `${API_PREFIX}/isolation`:
        sendJson(
          res,
          req,
          200,
          resolveIsolation(
            options.service.getSnapshot().manifest,
            options.isolation ?? { providers: [], components: {} },
          ),
        );
        return;
      case `${API_PREFIX}/styles`:
        sendJson(res, req, 200, options.service.getStyles());
        return;
      case `${API_PREFIX}/diagnostics`: {
        // Known findings listed in the baseline are already removed; the count says how many.
        const { baselinedCount } = options.service.getSnapshot();
        sendJson(res, req, 200, {
          ...options.service.getDiagnostics(),
          ...(baselinedCount ? { baselinedCount } : {}),
        });
        return;
      }
      case `${API_PREFIX}/status`: {
        const snapshot = options.service.getSnapshot();
        sendJson(res, req, 200, {
          status: snapshot.status,
          ...(snapshot.stats ? { stats: snapshot.stats } : {}),
          ...(snapshot.error ? { error: snapshot.error } : {}),
          ...(options.agents ? { agents: options.agents.agentCount() } : {}),
          ...(snapshot.baselinedCount ? { baselinedCount: snapshot.baselinedCount } : {}),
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
      case `${API_PREFIX}/axe-core.js`: {
        if (options.axeFile) {
          void serveAgentFile(res, req, options.axeFile);
          return;
        }
        sendJson(res, req, 404, { error: 'axe-core not available' });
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

/**
 * `GET|PUT|DELETE /__snoop/scenarios?component=<id>`: saved prop-override
 * scenarios of one component. Same-origin only, session token required, and
 * the only thing it writes is `.snoop/scenarios/<safe-id>.json`.
 */
async function handleScenarios(
  req: IncomingMessage,
  res: ServerResponse,
  options: SnoopMiddlewareOptions,
  forwardedHosts?: ReadonlySet<string>,
): Promise<void> {
  const origin = req.headers.origin;
  if (origin !== undefined && !isSameHostOrigin(origin, effectiveHost(req, forwardedHosts))) {
    sendJson(res, req, 403, { error: 'Cross-origin requests are not allowed' });
    return;
  }

  const token = req.headers['x-snoop-token'];
  if (typeof token !== 'string' || token !== options.service.token) {
    sendJson(res, req, 401, { error: 'Missing or invalid session token' });
    return;
  }

  const component = new URL(req.url ?? '/', 'http://snoop.local').searchParams.get('component');
  if (!component || component.length > 2048) {
    sendJson(res, req, 400, { error: 'Query must be ?component=<id>' });
    return;
  }

  if (!options.root) {
    sendJson(res, req, 501, { error: 'Project root is not configured for saved scenarios.' });
    return;
  }

  // A saved file may outlive its component (renamed or deleted in source), so
  // DELETE only needs the file to exist. Everything else needs a known component.
  const known = options.service.getSnapshot().manifest.nodes.some((node) => node.id === component);
  if (!known && req.method !== 'DELETE') {
    sendJson(res, req, 404, { error: 'Component not found' });
    return;
  }

  try {
    if (req.method === 'DELETE') {
      const ifMatch = req.headers['if-match'];
      const moveAside = new URL(req.url ?? '/', 'http://snoop.local').searchParams.get('moveAside');
      const result = await deleteScenarios(options.root, component, {
        ifMatch: typeof ifMatch === 'string' ? ifMatch : undefined,
        moveAside: moveAside === 'true',
      });
      if (!result.ok) {
        sendJson(res, req, result.status, {
          error: result.error,
          ...(result.unreadable ? { unreadable: result.unreadable } : {}),
        });
        return;
      }
      if (!result.removed && !known) {
        sendJson(res, req, 404, { error: 'Component not found' });
        return;
      }
      res.setHeader('ETag', '"missing"');
      sendJson(res, req, 200, { scenarios: [], revision: 'missing' });
      return;
    }

    if (req.method === 'PUT') {
      const contentType = req.headers['content-type'];
      if (
        typeof contentType !== 'string' ||
        !/^application\/json(\s*;|$)/i.test(contentType.trim())
      ) {
        sendJson(res, req, 415, { error: 'Content-Type must be application/json' });
        return;
      }
      const limit = SCENARIO_LIMITS.maxFileBytes;
      const declared = Number(req.headers['content-length']);
      const body =
        Number.isFinite(declared) && declared > limit
          ? undefined
          : await readLimitedBody(req, limit);
      if (body === undefined) {
        res.setHeader('Connection', 'close');
        sendJson(res, req, 413, { error: 'Request body too large' });
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        sendJson(res, req, 400, { error: 'Body must be valid JSON' });
        return;
      }
      const fields =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      const ifMatch = req.headers['if-match'];
      const result = await writeScenarios(options.root, component, fields.scenarios, {
        ifMatch: typeof ifMatch === 'string' ? ifMatch : undefined,
        moveAside: fields.moveAside === true,
      });
      if (!result.ok) {
        sendJson(res, req, result.status, {
          error: result.error,
          ...(result.unreadable ? { unreadable: result.unreadable } : {}),
        });
        return;
      }
      res.setHeader('ETag', `"${result.revision}"`);
      sendJson(res, req, 200, { scenarios: result.scenarios, revision: result.revision });
      return;
    }

    const current = await readScenarios(options.root, component);
    res.setHeader('ETag', `"${current.revision}"`);
    sendJson(res, req, 200, {
      scenarios: current.scenarios,
      revision: current.revision,
      ...(current.status === 'unreadable'
        ? {
            unreadable: {
              reason: current.reason,
              file: current.file,
              message: unreadableMessage(current.file, current.reason),
            },
          }
        : {}),
    });
  } catch {
    sendJson(res, req, 500, { error: 'Could not read or write .snoop/scenarios.' });
  }
}

/** `GET /__snoop/stories?component=<id>&story=<id>`: the literal args of one story. */
function handleStoryArgs(
  req: IncomingMessage,
  res: ServerResponse,
  options: SnoopMiddlewareOptions,
  forwardedHosts?: ReadonlySet<string>,
): void {
  const origin = req.headers.origin;
  if (origin !== undefined && !isSameHostOrigin(origin, effectiveHost(req, forwardedHosts))) {
    sendJson(res, req, 403, { error: 'Cross-origin requests are not allowed' });
    return;
  }

  const token = req.headers['x-snoop-token'];
  if (typeof token !== 'string' || token !== options.service.token) {
    sendJson(res, req, 401, { error: 'Missing or invalid session token' });
    return;
  }

  const query = StoriesQuerySchema.safeParse(
    Object.fromEntries(new URL(req.url ?? '/', 'http://snoop.local').searchParams),
  );
  if (!query.success) {
    sendJson(res, req, 400, { error: 'Query must be ?component=<id>&story=<id>' });
    return;
  }

  const result = resolveStoryArgs(
    options.service.getSnapshot().manifest,
    query.data.component,
    query.data.story,
  );
  sendJson(res, req, result.status, result.body);
}

async function handleComponentTests(
  req: IncomingMessage,
  res: ServerResponse,
  options: SnoopMiddlewareOptions,
): Promise<void> {
  const origin = req.headers.origin;
  if (
    origin !== undefined &&
    !isSameHostOrigin(origin, effectiveHost(req, options.forwardedHosts))
  ) {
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

  const diagnostics = options.service
    .getDiagnostics()
    .diagnostics.filter((diagnostic) => diagnostic.file === node.file);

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
  forwardedHosts?: ReadonlySet<string>,
): Promise<void> {
  const origin = req.headers.origin;
  if (origin !== undefined && !isSameHostOrigin(origin, effectiveHost(req, forwardedHosts))) {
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
    sendJson(res, req, 400, { error: 'Body must be valid JSON' });
    return;
  }

  const payload = parseMeasuredPayload(parsed);
  if (!payload) {
    sendJson(res, req, 400, { error: 'Body must be { route, elements } with valid elements' });
    return;
  }

  if (!service.getMeasuredDiagnostics) {
    sendJson(res, req, 404, { error: 'Not found' });
    return;
  }

  sendJson(res, req, 200, {
    route: payload.route,
    diagnostics: service.getMeasuredDiagnostics(payload.elements),
  });
}

/** The host the browser used: the validated forwarded host behind a proxy, else Host. */
function effectiveHost(
  req: IncomingMessage,
  forwardedHosts?: ReadonlySet<string> | readonly string[],
): string | undefined {
  const forwarded = req.headers['x-forwarded-host'];
  return forwardedHosts && typeof forwarded === 'string' ? forwarded : req.headers.host;
}

function isSameHostOrigin(origin: string, host: string | undefined): boolean {
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Resolves to the UTF-8 body, or undefined when it exceeds `limit` bytes. */
function readLimitedBody(req: IncomingMessage, limit: number): Promise<string | undefined> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;

    const finish = (value: string | undefined) => {
      if (done) return;
      done = true;
      resolvePromise(value);
    };

    req.on('data', (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > limit) {
        chunks.length = 0;
        finish(undefined);
        req.pause();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => finish(undefined));
  });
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

  if (pathname === basePath || pathname === `${basePath}/`) {
    return true;
  }

  // SPA fallback: any dashboard route (usage, diff, ...) serves the index so a
  // hard reload works. Paths whose last segment has an extension are assets.
  if (!pathname.startsWith(`${basePath}/`)) {
    return false;
  }
  const last = pathname.slice(pathname.lastIndexOf('/') + 1);
  return !last.includes('.');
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
