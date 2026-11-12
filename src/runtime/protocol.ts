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

export function isAgentMessage(value: unknown): value is AgentMessage {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }

  switch (value.kind) {
    case 'ready':
    case 'presence':
    case 'elements':
    case 'detail':
    case 'click':
    case 'hover':
      return true;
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
    case 'select':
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
    typeof value.payload.kind === 'string'
  );
}

export function parseRole(value: string | null | undefined): BridgeRole {
  return value === AGENT_ROLE ? AGENT_ROLE : DASHBOARD_ROLE;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
