import { statusLabel, connectionLabel } from './status.js';
import type { ScanStatus } from './api.js';
import type { ConnectionState } from './types.js';

export interface DrawerProps {
  connection: ConnectionState;
  host: string;
  agentConnected: boolean;
  status: ScanStatus;
  stats: { files: number; cachedFiles: number } | undefined;
}

/** Bottom status bar. Becomes the diagnostics and tests drawer in a later phase. */
export function Drawer({ connection, host, agentConnected, status, stats }: DrawerProps) {
  return (
    <footer class="status-bar">
      <div class="status-left">
        <div class={`connection-indicator is-${connection}`} title={connectionLabel(connection)}>
          <span class="connection-dot" aria-hidden="true" />
          <span>
            {connection === 'open'
              ? `Connected to ${host}`
              : connection === 'connecting'
                ? 'Connecting…'
                : 'Offline, retrying'}
          </span>
        </div>
        <span>{agentConnected ? 'App connected' : 'No app'}</span>
        <span>React · TypeScript</span>
      </div>
      <div class="status-right">
        <span>{statusLabel(status)}</span>
        {stats && (
          <span>
            {stats.files} files · {stats.cachedFiles} cached
          </span>
        )}
        <span>Snoop UI</span>
      </div>
    </footer>
  );
}
