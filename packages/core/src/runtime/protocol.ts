/**
 * Wire protocol shared by the dashboard, the runtime agent, and the dev-server
 * bridge.
 *
 * The bridge is a relay: dashboard messages travel to agents, agent messages
 * travel to dashboards. The server never interprets the payload, so both sides
 * can evolve without changing the server.
 */

export type BridgeRole = 'agent' | 'dashboard';

export const AGENT_ROLE: BridgeRole = 'agent';
export const DASHBOARD_ROLE: BridgeRole = 'dashboard';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface MeasuredElement {
  /** `file:line:col` taken from the `data-snoop-src` attribute. */
  src: string;
  tag: string;
  rect: Rect;
  /** console.error calls captured in this component's subtree. */
  consoleErrors?: string[];
  /** For <img> elements: naturalWidth (0 means failed load). */
  naturalWidth?: number;
  /** True if this element is an error boundary that caught an error. */
  errorBoundary?: boolean;
}

export interface MatchedDeclaration {
  property: string;
  /** The declaration as written, before the browser resolves variables. */
  value: string;
  important: boolean;
}

export interface MatchedRule {
  /** Selector text from the browser CSSOM. */
  selector: string;
  declarations: MatchedDeclaration[];
  /** Source order across the document's stylesheets. */
  order: number;
  /** Enclosing conditional at-rules, outermost first. */
  atRules: string[];
}

export interface ElementDetail {
  src: string;
  tag: string;
  rect: Rect;
  /** Curated computed-style values for the selected element only. */
  style: Record<string, string>;
  /** Class names currently on the element. */
  classes: string[];
  /** Inline declarations, limited to the curated style properties. */
  inlineStyle: Record<string, string>;
  /** Stylesheet rules that match the element, in document order. */
  matchedRules: MatchedRule[];
  /** Computed text color for contrast calculation. */
  computedColor?: string;
  /** Computed background color for contrast calculation. */
  computedBackgroundColor?: string;
  /** axe-core violations found on this element. */
  axeViolations?: Array<{ id: string; message: string; impact: string }>;
}

/** Messages sent by the runtime agent to the dashboard. */
export type AgentMessage =
  | { kind: 'ready' }
  | { kind: 'presence'; connected: boolean }
  | { kind: 'elements'; elements: MeasuredElement[] }
  | { kind: 'detail'; detail: ElementDetail }
  | { kind: 'click'; src: string }
  | { kind: 'hover'; src: string | null };

/** Messages sent by the dashboard to the runtime agent. */
export type DashboardMessage =
  | { kind: 'measure'; enabled: boolean }
  | { kind: 'inspect'; enabled: boolean }
  | { kind: 'isolate'; enabled: boolean }
  | {
      kind: 'select';
      srcs: string[];
      /** Scroll the first source to the centre of the viewport. */
      reveal?: boolean;
    }
  | { kind: 'sync' };

export type RelayPayload = AgentMessage | DashboardMessage;

export interface RelayEnvelope {
  type: 'relay';
  payload: RelayPayload;
}

/** Reject malformed messages at the bridge instead of crashing either side. */
export function isAgentMessage(value: unknown): value is AgentMessage {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }

  switch (value.kind) {
    case 'ready':
      return true;
    case 'presence':
      return typeof value.connected === 'boolean';
    case 'elements':
      return isArray(value.elements, isMeasuredElement);
    case 'detail':
      return isElementDetail(value.detail);
    case 'click':
      return isNonEmptyString(value.src);
    case 'hover':
      return value.src === null || isNonEmptyString(value.src);
    default:
      return false;
  }
}

export function isDashboardMessage(value: unknown): value is DashboardMessage {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }

  switch (value.kind) {
    case 'measure':
    case 'inspect':
    case 'isolate':
      return typeof value.enabled === 'boolean';
    case 'select':
      return isArray(value.srcs, isNonEmptyString) && isOptionalBoolean(value.reveal);
    case 'sync':
      return true;
    default:
      return false;
  }
}

export function isRelayEnvelope(value: unknown): value is RelayEnvelope {
  return (
    isRecord(value) &&
    value.type === 'relay' &&
    isRecord(value.payload) &&
    (isAgentMessage(value.payload) || isDashboardMessage(value.payload))
  );
}

export function parseRole(value: string | null | undefined): BridgeRole {
  return value === AGENT_ROLE ? AGENT_ROLE : DASHBOARD_ROLE;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isElementDetail(value: unknown): value is ElementDetail {
  return (
    isRecord(value) &&
    isNonEmptyString(value.src) &&
    isNonEmptyString(value.tag) &&
    isRect(value.rect) &&
    isStringRecord(value.style) &&
    isArray(value.classes, isNonEmptyString) &&
    isStringRecord(value.inlineStyle) &&
    isArray(value.matchedRules, isMatchedRule) &&
    (value.computedColor === undefined || typeof value.computedColor === 'string') &&
    (value.computedBackgroundColor === undefined ||
      typeof value.computedBackgroundColor === 'string') &&
    (value.axeViolations === undefined || isArray(value.axeViolations, isAxeViolation))
  );
}

function isAxeViolation(value: unknown): value is { id: string; message: string; impact: string } {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.message) &&
    isNonEmptyString(value.impact)
  );
}

function isRect(value: unknown): value is Rect {
  return (
    isRecord(value) &&
    isNumber(value.x) &&
    isNumber(value.y) &&
    isNumber(value.width) &&
    isNumber(value.height) &&
    isNumber(value.top) &&
    isNumber(value.left) &&
    isNumber(value.right) &&
    isNumber(value.bottom)
  );
}

function isMeasuredElement(value: unknown): value is MeasuredElement {
  return (
    isRecord(value) &&
    isNonEmptyString(value.src) &&
    isNonEmptyString(value.tag) &&
    isRect(value.rect) &&
    (value.consoleErrors === undefined || isArray(value.consoleErrors, isNonEmptyString)) &&
    (value.naturalWidth === undefined || typeof value.naturalWidth === 'number') &&
    (value.errorBoundary === undefined || typeof value.errorBoundary === 'boolean')
  );
}

function isMatchedRule(value: unknown): value is MatchedRule {
  return (
    isRecord(value) &&
    isNonEmptyString(value.selector) &&
    isNumber(value.order) &&
    isArray(value.atRules, isNonEmptyString) &&
    isArray(value.declarations, isMatchedDeclaration)
  );
}

function isMatchedDeclaration(value: unknown): value is MatchedDeclaration {
  return (
    isRecord(value) &&
    isNonEmptyString(value.property) &&
    typeof value.value === 'string' &&
    typeof value.important === 'boolean'
  );
}

function isArray<T>(value: unknown, guard: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string');
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isOptionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}
