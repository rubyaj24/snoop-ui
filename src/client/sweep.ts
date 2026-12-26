import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';

/** Time the dashboard waits for one route before moving on. */
export const ROUTE_TIMEOUT_MS = 10_000;

/**
 * Decide what to do with a swept route once the iframe has settled. An app may
 * redirect, so the result belongs to `resolved`. When an earlier route in the
 * same sweep already produced `resolved`, the redirect is recorded but the
 * measurements are not committed again, so the first result is not overwritten.
 */
export function planRouteResult(
  route: string,
  resolved: string,
  committed: ReadonlySet<string>,
): { target: string; commit: boolean; redirectedTo?: string } {
  return {
    target: resolved,
    commit: !(resolved !== route && committed.has(resolved)),
    ...(resolved !== route ? { redirectedTo: resolved } : {}),
  };
}

/** Extensions that are served as HTML or no document at all. Anything else is skipped. */
const HTML_EXTENSIONS = new Set(['html', 'htm']);

/**
 * Turn a URL or path into a sweepable route (`/pricing`), or `undefined` when it
 * should be skipped. Same-origin only. Hash and query are dropped and a trailing
 * slash is removed, so `/a/`, `/a?x=1` and `/a#top` are the same route.
 */
export function normalizeRoute(url: string, origin: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed === '' || trimmed.startsWith('#')) {
    return undefined;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, origin);
  } catch {
    return undefined;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return undefined;
  }
  if (parsed.origin !== new URL(origin).origin) {
    return undefined;
  }

  let path = parsed.pathname;
  if (path.length > 1 && path.endsWith('/')) {
    path = path.replace(/\/+$/, '') || '/';
  }

  const lastSegment = path.slice(path.lastIndexOf('/') + 1);
  const dot = lastSegment.lastIndexOf('.');
  if (dot > 0 && !HTML_EXTENSIONS.has(lastSegment.slice(dot + 1).toLowerCase())) {
    return undefined;
  }

  return path;
}

/** The slice of a DOM anchor that link discovery reads. */
export interface LinkLike {
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
}

/** The slice of a DOM document that link discovery reads. */
export interface DocumentLike {
  baseURI?: string;
  querySelectorAll(selector: string): ArrayLike<LinkLike>;
}

/**
 * Collect sweepable routes from the anchors of a document, in document order
 * without duplicates. Downloads, `target=_blank`, `mailto:`/`tel:` and
 * cross-origin links are skipped. Nothing is clicked or submitted.
 */
export function discoverLinks(doc: DocumentLike, origin: string): string[] {
  const base = doc.baseURI ?? origin;
  const found: string[] = [];
  const seen = new Set<string>();
  const anchors = doc.querySelectorAll('a[href]');

  for (let i = 0; i < anchors.length; i += 1) {
    const anchor = anchors[i];
    if (!anchor || anchor.hasAttribute('download')) {
      continue;
    }

    const target = anchor.getAttribute('target');
    if (target !== null && target.toLowerCase() === '_blank') {
      continue;
    }

    const href = anchor.getAttribute('href');
    if (href === null) {
      continue;
    }

    let absolute: string;
    try {
      absolute = new URL(href.trim(), base).href;
    } catch {
      continue;
    }

    const route = normalizeRoute(absolute, origin);
    if (route !== undefined && !seen.has(route)) {
      seen.add(route);
      found.push(route);
    }
  }

  return found;
}

/**
 * Routes still to visit, in queue order, deduplicated, without visited ones,
 * capped so visited plus returned never exceeds `max`.
 */
export function nextRoutes(
  queue: readonly string[],
  visited: ReadonlySet<string>,
  max: number,
): string[] {
  const room = Math.max(0, max - visited.size);
  const picked: string[] = [];
  const seen = new Set<string>();

  for (const route of queue) {
    if (picked.length >= room) {
      break;
    }
    if (visited.has(route) || seen.has(route)) {
      continue;
    }
    seen.add(route);
    picked.push(route);
  }

  return picked;
}

export interface MergedFinding {
  diagnostic: Diagnostic;
  /** Every route that produced this finding, sorted. */
  routes: string[];
}

export function findingKey(diagnostic: Pick<Diagnostic, 'code' | 'fingerprint'>): string {
  return `${diagnostic.code}\u0000${diagnostic.fingerprint}`;
}

/**
 * Merge per-route diagnostics. The same `code + fingerprint` on several routes
 * becomes one finding that lists all of them. Output order is deterministic.
 */
export function mergeFindings(
  perRoute: ReadonlyMap<string, readonly Diagnostic[]>,
): MergedFinding[] {
  const merged = new Map<string, MergedFinding>();
  const routes = [...perRoute.keys()].sort(compare);

  for (const route of routes) {
    for (const diagnostic of perRoute.get(route) ?? []) {
      const key = findingKey(diagnostic);
      const existing = merged.get(key);
      if (existing) {
        if (!existing.routes.includes(route)) {
          existing.routes.push(route);
        }
      } else {
        merged.set(key, { diagnostic, routes: [route] });
      }
    }
  }

  return [...merged.values()].sort((a, b) =>
    compare(
      `${a.diagnostic.file}\u0000${a.diagnostic.code}\u0000${a.diagnostic.fingerprint}`,
      `${b.diagnostic.file}\u0000${b.diagnostic.code}\u0000${b.diagnostic.fingerprint}`,
    ),
  );
}

/** Up to `limit` route chips plus the number left over, for display. */
export function routeChips(
  routes: readonly string[],
  limit = 2,
): { shown: string[]; more: number } {
  return { shown: routes.slice(0, limit), more: Math.max(0, routes.length - limit) };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type SettleReason = 'settled' | 'timeout' | 'cancelled';

export interface Settler {
  /** Call on every `elements` message. */
  bump(): void;
  /** Stop waiting. The promise resolves with `cancelled`. */
  cancel(): void;
  /** Resolves `settled` after `settleMs` without a bump (once one arrived), else `timeout`. */
  done: Promise<SettleReason>;
}

export interface SettleTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/**
 * Wait for the agent to go quiet. The quiet window only starts after the first
 * bump, so a page that never reports measurements ends at the timeout instead of
 * being treated as settled and empty.
 */
export function createSettler(
  settleMs: number,
  timeoutMs: number = ROUTE_TIMEOUT_MS,
  timers: SettleTimers = {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as number),
  },
): Settler {
  let finish: (reason: SettleReason) => void = () => undefined;
  let quiet: unknown;
  let finished = false;

  const done = new Promise<SettleReason>((resolve) => {
    finish = (reason) => {
      if (finished) return;
      finished = true;
      timers.clearTimeout(limit);
      if (quiet !== undefined) timers.clearTimeout(quiet);
      resolve(reason);
    };
  });
  const limit = timers.setTimeout(() => finish('timeout'), timeoutMs);

  return {
    bump() {
      if (finished) return;
      if (quiet !== undefined) timers.clearTimeout(quiet);
      quiet = timers.setTimeout(() => finish('settled'), settleMs);
    },
    cancel() {
      finish('cancelled');
    },
    done,
  };
}

export interface PassiveRecorderOptions<T> {
  /** Current route of the preview iframe, or `undefined` when unreadable. */
  readRoute: () => string | undefined;
  /** Store the elements measured for a route. */
  commit: (route: string, elements: T[]) => void;
  /** True while a sweep owns recording. */
  isBusy: () => boolean;
  settleMs: () => number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface PassiveRecorder<T> {
  /** Called for every `elements` message. */
  observe(elements: T[]): void;
  cancel(): void;
}

/**
 * Record the route the user is looking at once measurements go quiet. The route
 * is read when the elements arrive and again when the timer fires. If the iframe
 * navigated in between, the elements belong to the old page and are dropped
 * instead of being stored under the new route.
 */
export function createPassiveRecorder<T>(options: PassiveRecorderOptions<T>): PassiveRecorder<T> {
  const setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer =
    options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let handle: unknown;

  return {
    observe(elements) {
      clearTimer(handle);
      const arrivedOn = options.readRoute();
      handle = setTimer(() => {
        if (!arrivedOn || elements.length === 0 || options.isBusy()) return;
        if (options.readRoute() !== arrivedOn) return;
        options.commit(arrivedOn, elements);
      }, options.settleMs());
    },
    cancel() {
      clearTimer(handle);
    },
  };
}
