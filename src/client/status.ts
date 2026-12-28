import type { ScanStatus } from './api.js';
import type { ConnectionState } from './types.js';

export function statusLabel(status: ScanStatus): string {
  switch (status) {
    case 'scanning':
      return 'Scanning';
    case 'ready':
      return 'Up to date';
    case 'error':
      return 'Scan failed';
    default:
      return 'Waiting';
  }
}

/**
 * Header note for the live-update connection. A healthy connection needs no
 * label (calm by default), so this only returns text when updates have
 * stopped. The workspace explains a preview that has not connected.
 */
export function connectionProblem(connection: ConnectionState): string | null {
  return connection === 'closed' ? 'Offline, retrying' : null;
}

/** Scan status with the cached file count, folded into the header. */
export function scanSummary(
  status: ScanStatus,
  stats: { files: number; cachedFiles: number } | undefined,
): string {
  const label = statusLabel(status);
  return stats ? `${label} · ${stats.files} files · ${stats.cachedFiles} cached` : label;
}
