import type { ScanStatus } from './api.js';

/** How long the dashboard waits for the app preview before it shows a connection hint. */
export const CONNECT_HINT_DELAY_MS = 6000;
/** How long the dashboard waits for element details before it offers a retry. */
export const DETAIL_TIMEOUT_MS = 5000;

const RECONNECT_BASE_MS = 1500;
const RECONNECT_MAX_MS = 15000;

/** Delay before the nth reconnect attempt (0-based): 1.5s, 3s, 6s, 12s, then 15s. */
export function reconnectDelay(attempt: number): number {
  const exponent = Math.max(0, Math.min(attempt, 10));
  return Math.min(RECONNECT_BASE_MS * 2 ** exponent, RECONNECT_MAX_MS);
}

export type DetailWait = 'reading' | 'missing' | 'timeout';

/**
 * Why element styles are still absent. `missing` means the agent answered that
 * no element is rendered; `timeout` means no answer arrived in time.
 */
export function detailWaitState(input: { missing: boolean; timedOut: boolean }): DetailWait {
  if (input.missing) return 'missing';
  return input.timedOut ? 'timeout' : 'reading';
}

export function detailWaitMessage(state: DetailWait, componentName: string): string {
  switch (state) {
    case 'missing':
      return `${componentName} is not rendered on the current page. Navigate the preview to a page that uses it.`;
    case 'timeout':
      return 'The preview did not send element styles. It may still be loading or may have stopped.';
    default:
      return 'Reading element styles…';
  }
}

/**
 * Text for a panel that is waiting for the app preview. Before the hint delay it
 * stays short; afterwards it says what to check.
 */
export function waitingForPreview(subject: string, hintDue: boolean): string {
  if (!hintDue) return `Waiting for the ${subject} to connect.`;
  return (
    `Still waiting for the ${subject} to connect. Check that the dev server is running ` +
    'and the page has loaded. In a Next.js app, the root layout needs the Snoop agent ' +
    'script that `snoop init` adds.'
  );
}

export type ExplorerListState = 'scanning' | 'empty' | 'list';

/**
 * The component list is only called empty once a scan has finished. Until then
 * (no snapshot, or a scan that is idle or running) it reads as scanning.
 */
export function explorerListState(
  hasSnapshot: boolean,
  status: ScanStatus,
  nodeCount: number,
): ExplorerListState {
  if (nodeCount > 0) return 'list';
  if (!hasSnapshot || status === 'idle' || status === 'scanning') return 'scanning';
  return 'empty';
}
