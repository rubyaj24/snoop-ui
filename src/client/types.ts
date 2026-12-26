import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { Settler } from './sweep.js';

export type ConnectionState = 'connecting' | 'open' | 'closed';
export type ViewMode = 'canvas' | 'inspector';

export interface RouteResult {
  elementCount: number;
  diagnostics: Diagnostic[];
  visitedAt: number;
}

export type SweepPhase = 'idle' | 'running' | 'done' | 'aborted';

export interface SweepProgress {
  phase: SweepPhase;
  done: number;
  total: number;
  current?: string;
  /** Routes that never reported measurements before the timeout. */
  skipped: string[];
  /** Routes that redirected, keyed by the requested route. */
  redirects: Record<string, string>;
}

export interface SweepRuntime {
  active: boolean;
  abort: boolean;
  /** True once the iframe fired `load` for the route being swept. */
  loaded: boolean;
  settler: Settler | null;
}
