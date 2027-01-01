/**
 * Messages between the dashboard and the isolated canvas frame (Vite and
 * Next.js share them). Kept apart from `protocol.ts` so the runtime agent,
 * which never handles them, does not ship them.
 */
import { isRecord } from './protocol.js';

// The browser side uses hand-written guards mirroring the server's zod schemas, to keep zod out of the bundle budget.

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/**
 * Live prop overrides for the isolated canvas. These travel by `postMessage`
 * between the dashboard and the canvas frame, not through the WebSocket relay:
 * the canvas is mounted by the adapter, and the message is plain JSON.
 */
export const CANVAS_DASHBOARD_SOURCE = 'snoop-dashboard';
export const CANVAS_SOURCE = 'snoop-canvas';

/** A function prop is sent as this marker; the canvas turns it into a logging stub. */
export const FUNCTION_MARKER_KEY = '$snoopFn';
export const MAX_OVERRIDE_BYTES = 200_000;

/** Dashboard to canvas: the full set of overrides for one component (not a diff). */
export interface CanvasPropsMessage {
  source: typeof CANVAS_DASHBOARD_SOURCE;
  type: 'props';
  component: string;
  props: Record<string, unknown>;
}

/** Canvas to dashboard: ready for overrides, or a logged function-prop call. */
export type CanvasEvent = { source: typeof CANVAS_SOURCE; component: string } & (
  | { type: 'props-ready' }
  | { type: 'call'; prop: string; args: unknown[] }
  | { type: 'size'; height: number }
);

/** Content height limits, in CSS pixels, accepted from a canvas `size` event. */
export const MIN_CANVAS_CONTENT_HEIGHT = 0;
export const MAX_CANVAS_CONTENT_HEIGHT = 2000;

/** A JSON value the canvas can safely receive: no `__proto__` keys, no non-JSON types. */
export function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 32) return false;
  if (value === null) return true;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return true;
    case 'number':
      return Number.isFinite(value);
    case 'object': {
      if (Array.isArray(value)) return value.every((item) => isJsonValue(item, depth + 1));
      const proto = Object.getPrototypeOf(value) as unknown;
      if (proto !== Object.prototype && proto !== null) return false;
      return Object.entries(value as Record<string, unknown>).every(
        ([key, item]) => key !== '__proto__' && isJsonValue(item, depth + 1),
      );
    }
    default:
      return false;
  }
}

const OVERRIDE_NAME = /^[A-Za-z_$][\w$-]*$/;

/** Validate a dashboard-to-canvas message; anything else is rejected. */
export function isCanvasPropsMessage(value: unknown): value is CanvasPropsMessage {
  if (!isRecord(value) || value.source !== CANVAS_DASHBOARD_SOURCE || value.type !== 'props') {
    return false;
  }
  if (!isNonEmptyString(value.component) || !isRecord(value.props) || Array.isArray(value.props)) {
    return false;
  }
  const props = value.props as Record<string, unknown>;
  return (
    Object.keys(props).every((name) => OVERRIDE_NAME.test(name)) &&
    isJsonValue(props) &&
    JSON.stringify(props).length <= MAX_OVERRIDE_BYTES
  );
}

/** Validate a canvas-to-dashboard event. */
export function parseCanvasEvent(value: unknown): CanvasEvent | null {
  if (!isRecord(value) || value.source !== CANVAS_SOURCE || !isNonEmptyString(value.component)) {
    return null;
  }
  if (value.type === 'props-ready') {
    return { source: CANVAS_SOURCE, component: value.component, type: 'props-ready' };
  }
  if (value.type === 'size') {
    const height = value.height;
    if (typeof height !== 'number' || !Number.isFinite(height)) return null;
    return {
      source: CANVAS_SOURCE,
      component: value.component,
      type: 'size',
      height: Math.round(
        Math.min(MAX_CANVAS_CONTENT_HEIGHT, Math.max(MIN_CANVAS_CONTENT_HEIGHT, height)),
      ),
    };
  }
  if (value.type === 'call' && isNonEmptyString(value.prop) && Array.isArray(value.args)) {
    return {
      source: CANVAS_SOURCE,
      component: value.component,
      type: 'call',
      prop: value.prop,
      args: value.args.slice(0, 10).map((arg) => (isJsonValue(arg) ? arg : '[unserializable]')),
    };
  }
  return null;
}
