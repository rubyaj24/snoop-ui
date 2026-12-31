import { useState } from 'preact/hooks';
import type { ScanSnapshot, ScanStatus, SessionInfo } from './api.js';
import { connectionProblem, scanSummary } from './status.js';
import type { ConnectionState } from './types.js';
import { headerSummary } from './workspace-layout.js';
import type { CapabilityReport } from './component-usages.js';

export interface HeaderProps {
  host: string;
  basePath: string;
  session: SessionInfo | null;
  snapshot: ScanSnapshot | null;
  issueTotal: number;
  usagePage: boolean;
  diffPage: boolean;
  connection: ConnectionState;
  status: ScanStatus;
  stats: { files: number; cachedFiles: number } | undefined;
  drawerOpen: boolean;
  capabilityReport: CapabilityReport;
  openDiagnostics(): void;
  goTo(target: string): void;
}

export function Header({
  host,
  basePath,
  session,
  snapshot,
  issueTotal,
  usagePage,
  diffPage,
  connection,
  status,
  stats,
  drawerOpen,
  capabilityReport,
  openDiagnostics,
  goTo,
}: HeaderProps) {
  const [capsOpen, setCapsOpen] = useState(false);
  const base = basePath.replace(/\/+$/, '');
  const nav = [
    { label: 'Workbench', href: basePath, current: !usagePage && !diffPage },
    { label: 'Usage map', href: `${base}/usage`, current: usagePage },
    { label: 'Diff', href: `${base}/diff`, current: diffPage },
  ];
  return (
    <header class="topbar">
      <div class="brand">
        <div class="brand-wordmark">
          <span class="snoop">Snoop</span>
          <span class="ui">UI</span>
        </div>
        <span class="brand-divider" aria-hidden="true" />
        <span class="brand-project">{host}</span>
      </div>

      <nav class="topbar-nav" aria-label="Views">
        {nav.map((item) => (
          <a
            key={item.label}
            class={item.current ? 'topbar-link is-active' : 'topbar-link'}
            href={item.href}
            aria-current={item.current ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              goTo(item.href);
            }}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <div class="topbar-actions">
        {connectionProblem(connection) && (
          <div
            class="connection-indicator is-closed"
            role="status"
            title="Live updates stopped. Snoop keeps retrying; check that the dev server is running."
          >
            <span class="connection-dot" aria-hidden="true" />
            <span>{connectionProblem(connection)}</span>
          </div>
        )}
        <span class="topbar-status" title={scanSummary(status, stats)}>
          {scanSummary(status, stats)}
        </span>
        <button
          type="button"
          class={drawerOpen ? 'issue-count is-active' : 'issue-count'}
          aria-expanded={drawerOpen}
          aria-controls="diagnostics-drawer"
          onClick={openDiagnostics}
          title={
            snapshot?.baselinedCount
              ? `Open diagnostics. ${snapshot.baselinedCount} known finding(s) are hidden by .snoop/baseline.json; run snoop scan --update-baseline after fixing them.`
              : 'Open diagnostics'
          }
        >
          {headerSummary(
            snapshot ? snapshot.manifest.nodes.length : null,
            issueTotal,
            snapshot?.baselinedCount ?? 0,
          )}
        </button>
        <div class="capabilities">
          <button
            type="button"
            class={capsOpen ? 'btn btn-secondary is-active' : 'btn btn-secondary'}
            aria-expanded={capsOpen}
            aria-controls="capability-report"
            onClick={() => setCapsOpen(!capsOpen)}
          >
            Capabilities
          </button>
          {capsOpen && (
            <div
              class="capability-popover"
              id="capability-report"
              role="dialog"
              aria-label="Capability report"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setCapsOpen(false);
              }}
            >
              <dl class="capability-facts">
                {capabilityReport.facts.map((fact) => (
                  <div key={fact.label}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
              <ul class="capability-features">
                {capabilityReport.features.map((feature) => (
                  <li key={feature.name} class={feature.available ? 'is-on' : 'is-off'}>
                    <span>
                      {feature.available ? 'Available' : 'Unavailable'} · {feature.name}
                    </span>
                    {feature.reason && <span class="decl-source">{feature.reason}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <a class="btn btn-secondary" href={session?.appUrl ?? '/'} target="_blank" rel="noreferrer">
          Open app
        </a>
      </div>
    </header>
  );
}
