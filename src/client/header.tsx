import type { ScanSnapshot, SessionInfo } from './api.js';

export interface HeaderProps {
  host: string;
  basePath: string;
  session: SessionInfo | null;
  snapshot: ScanSnapshot | null;
  issueTotal: number;
  usagePage: boolean;
  diffPage: boolean;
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
  goTo,
}: HeaderProps) {
  return (
    <header class="topbar">
      <div class="brand">
        <div class="brand-wordmark">
          <span class="snoop">Snoop</span>
          <span class="ui">UI</span>
        </div>
        <span class="brand-divider" aria-hidden="true" />
        <div class="brand-path">
          <span class="brand-project">{host}</span>
          <span class="brand-separator">/</span>
          <span class="brand-route">{session?.basePath ?? '/ui'}</span>
        </div>
      </div>

      <div class="topbar-actions">
        <span class="mvp-tag">Workbench · Local</span>
        <span class="workspace-summary">
          {snapshot
            ? `${snapshot.manifest.nodes.length} components · ${issueTotal} ${issueTotal === 1 ? 'issue' : 'issues'}`
            : 'Waiting for the first scan'}
        </span>
        <a
          class="btn btn-secondary"
          href={usagePage || diffPage ? basePath : `${basePath.replace(/\/+$/, '')}/usage`}
          onClick={(e) => {
            e.preventDefault();
            goTo(usagePage || diffPage ? basePath : `${basePath.replace(/\/+$/, '')}/usage`);
          }}
        >
          {usagePage ? 'Inspector' : diffPage ? 'Inspector' : 'Usage map'}
        </a>
        <a class="btn btn-secondary" href={session?.appUrl ?? '/'} target="_blank" rel="noreferrer">
          Open app
        </a>
      </div>
    </header>
  );
}
