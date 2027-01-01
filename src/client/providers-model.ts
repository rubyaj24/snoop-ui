import type {
  ComponentIsolation,
  IsolationReport,
  IsolationStatus,
} from '@snoopui/core/server/isolation.js';

export type { ComponentIsolation, IsolationReport, IsolationStatus };

/** What the canvas reported after applying wrappers (`snoop-canvas` / `isolation` message). */
export interface CanvasIsolationResult {
  component: string;
  applied: string[];
  errors: { kind: string; name: string; message: string }[];
}

/** Parse a `message` event payload from the canvas; null for anything else. */
export function parseCanvasIsolation(data: unknown): CanvasIsolationResult | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record.source !== 'snoop-canvas' || record.type !== 'isolation') return null;
  if (typeof record.component !== 'string') return null;
  const applied = Array.isArray(record.applied)
    ? record.applied.filter((name): name is string => typeof name === 'string')
    : [];
  const errors = Array.isArray(record.errors)
    ? record.errors.flatMap((entry) => {
        if (typeof entry !== 'object' || entry === null) return [];
        const item = entry as Record<string, unknown>;
        return [
          {
            kind: String(item.kind ?? 'provider'),
            name: String(item.name ?? ''),
            message: String(item.message ?? ''),
          },
        ];
      })
    : [];
  return { component: record.component, applied, errors };
}

/** Footer text: `Isolation: 15 supported · 1 with wrappers · 1 limited`. */
export function isolationFooter(summary: IsolationReport['summary']): string {
  return `Isolation: ${summary.supported} supported · ${summary.wrappers} with wrappers · ${summary.limited} limited`;
}

export interface CanvasStatus {
  tone: 'ok' | 'warn';
  label: string;
  /** Wrapper names, outermost first. */
  chain: string[];
  /** Stage badge, shown only when wrappers are applied. */
  stageBadge: string | null;
}

/** The status bar over the canvas: how the selected component is being isolated. */
export function canvasStatus(isolation: ComponentIsolation | undefined): CanvasStatus | null {
  if (!isolation) return null;
  if (isolation.status === 'limited') {
    return { tone: 'warn', label: 'Cannot be isolated', chain: [], stageBadge: null };
  }
  const chain = isolation.providers.map((provider) => provider.name);
  if (chain.length > 0) {
    return { tone: 'ok', label: 'Isolated with wrappers', chain, stageBadge: 'Wrappers applied' };
  }
  return { tone: 'ok', label: 'Isolated', chain: [], stageBadge: null };
}

export interface ProviderCard {
  name: string;
  state: 'applied' | 'failed';
  /** `Applied · 1/2`: position in the wrapper chain. */
  badge: string;
  /** Evidence lines from detected needs this wrapper covers. */
  evidence: string[];
  message?: string;
}

/** One card per applied wrapper. `result` is the canvas report, when it has arrived. */
export function providerCards(
  isolation: ComponentIsolation,
  result: CanvasIsolationResult | null,
): ProviderCard[] {
  const total = isolation.providers.length;
  return isolation.providers.map((provider, index) => {
    const failure = result?.errors.find(
      (error) => error.kind === 'provider' && error.name === provider.name,
    );
    const evidence = isolation.needs
      .filter((need) => need.provider === provider.name)
      .map((need) => need.evidence);
    return {
      name: provider.name,
      state: failure ? 'failed' : 'applied',
      badge: failure ? 'Failed' : `Applied · ${index + 1}/${total}`,
      evidence,
      ...(failure ? { message: failure.message } : {}),
    };
  });
}

/** Detected needs no applied wrapper covers: the component may render without context. */
export function uncoveredNeeds(isolation: ComponentIsolation): ComponentIsolation['needs'] {
  return isolation.needs.filter((need) => need.covered !== true);
}

/** Router is shown as "Not needed" unless a router need was detected. */
export function routerNeeded(isolation: ComponentIsolation): boolean {
  return isolation.needs.some((need) => need.kind === 'router');
}
