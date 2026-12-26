import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import { DEFAULT_SWEEP, type ComponentTestResult, type SessionInfo } from './api.js';
import { diagnosticTitle, formatLocation } from './insights.js';
import { ROUTE_TIMEOUT_MS, findingKey, routeChips } from './sweep.js';
import type { DrawerTab } from './workspace-layout.js';
import type { RouteResult, SweepProgress, ViewMode } from './types.js';

const MAX_ROUTE_ROWS = 20;
const MAX_ISSUE_ROWS = 200;

export interface DrawerProps {
  open: boolean;
  tab: DrawerTab;
  setTab(tab: DrawerTab): void;
  onClose(): void;
  session: SessionInfo | null;
  allDiagnostics: Diagnostic[];
  selected: ComponentNode | null;
  selectedDiagnostics: Diagnostic[];
  agentConnected: boolean;
  viewMode: ViewMode;
  sweepProgress: SweepProgress;
  routeResults: ReadonlyMap<string, RouteResult>;
  discoveredRoutes: string[];
  sweptFindings: readonly unknown[];
  sweptRoutes: ReadonlyMap<string, string[]>;
  runSweep(): Promise<void>;
  abortSweep(): void;
  clearSweep(): void;
  testResult: ComponentTestResult | null;
  testsLoading: boolean;
  testsError: string | null;
  runTests(id: string): Promise<void>;
}

const DRAWER_TABS: readonly { id: DrawerTab; label: string }[] = [
  { id: 'diagnostics', label: 'Diagnostics' },
  { id: 'tests', label: 'Test results' },
];

/** Bottom drawer: workspace-wide diagnostics with the route sweep, and test results. */
export function Drawer(props: DrawerProps) {
  const {
    open,
    tab,
    setTab,
    onClose,
    session,
    allDiagnostics,
    selected,
    selectedDiagnostics,
    agentConnected,
    viewMode,
    sweepProgress,
    routeResults,
    discoveredRoutes,
    sweptFindings,
    sweptRoutes,
    runSweep,
    abortSweep,
    clearSweep,
    testResult,
    testsLoading,
    testsError,
    runTests,
  } = props;
  if (!open) return null;
  const shown = allDiagnostics.slice(0, MAX_ISSUE_ROWS);
  return (
    <section class="drawer" id="diagnostics-drawer" aria-label="Diagnostics and test results">
      <div class="drawer-header">
        <div class="tabs drawer-tabs" role="tablist" aria-label="Drawer sections">
          {DRAWER_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              class={tab === item.id ? 'tab is-active' : 'tab'}
              onClick={() => setTab(item.id)}
            >
              {item.id === 'diagnostics' ? `${item.label} · ${allDiagnostics.length}` : item.label}
            </button>
          ))}
        </div>
        <button type="button" class="btn btn-ghost drawer-close" onClick={onClose}>
          Close
        </button>
      </div>

      {tab === 'diagnostics' && (
        <div class="style-declarations drawer-body">
          <SweepPanel
            settings={session?.sweep ?? DEFAULT_SWEEP}
            progress={sweepProgress}
            results={routeResults}
            discovered={discoveredRoutes}
            findingCount={sweptFindings.length}
            disabled={!agentConnected || viewMode !== 'inspector'}
            onSweep={() => void runSweep()}
            onAbort={abortSweep}
            onClear={clearSweep}
          />
          {shown.length === 0 ? (
            <div class="muted-note">No issues found.</div>
          ) : (
            shown.map((diagnostic) => (
              <div class="style-declaration style-declaration-error" key={diagnostic.fingerprint}>
                <div class="decl-header">
                  <span class="decl-label">{diagnosticTitle(diagnostic)}</span>
                  <span class="decl-value">{diagnostic.severity}</span>
                </div>
                <span class="decl-near-match">{diagnostic.message}</span>
                <RouteChips routes={sweptRoutes.get(findingKey(diagnostic))} />
                <span class="decl-file">
                  {formatLocation({
                    file: diagnostic.file,
                    line: diagnostic.range.start.line,
                  })}
                </span>
                {diagnostic.fix && (
                  <span class="decl-token">Replace with {diagnostic.fix.text}</span>
                )}
              </div>
            ))
          )}
          {allDiagnostics.length > shown.length && (
            <div class="muted-note">+{allDiagnostics.length - shown.length} more issues</div>
          )}
        </div>
      )}

      {tab === 'tests' && (
        <div class="style-declarations drawer-body">
          <div class="test-run-bar">
            <span class="section-title">Per-component tests</span>
            <button
              type="button"
              class="chip"
              disabled={!selected || testsLoading}
              onClick={() => selected && void runTests(selected.id)}
            >
              <span class="chip-dot" aria-hidden="true" />
              {testsLoading ? 'Running…' : 'Run tests'}
            </button>
          </div>

          {!selected ? (
            <div class="muted-note">Select a component to run its tests.</div>
          ) : (
            <>
              <span class="section-title">Snoop diagnostics</span>
              {(testResult?.diagnostics ?? selectedDiagnostics).length === 0 ? (
                <div class="muted-note">No Snoop diagnostics for {selected.name}.</div>
              ) : (
                (testResult?.diagnostics ?? selectedDiagnostics).map((diagnostic) => (
                  <div
                    class="style-declaration style-declaration-error"
                    key={diagnostic.fingerprint}
                  >
                    <div class="decl-header">
                      <span class="decl-label">{diagnosticTitle(diagnostic)}</span>
                      <span class="decl-value">{diagnostic.severity}</span>
                    </div>
                    <span class="decl-near-match">{diagnostic.message}</span>
                    <span class="decl-file">
                      {formatLocation({
                        file: diagnostic.file,
                        line: diagnostic.range.start.line,
                      })}
                    </span>
                  </div>
                ))
              )}

              <span class="section-title">Project tests</span>
              {testsError ? (
                <div class="style-declaration style-declaration-error">
                  <span class="decl-label">Could not run tests</span>
                  <span class="decl-near-match">{testsError}</span>
                </div>
              ) : !testResult ? (
                <div class="muted-note">Run Vitest or Jest tests filtered to {selected.name}.</div>
              ) : testResult.runnerError ? (
                <div class="muted-note">{testResult.runnerError}</div>
              ) : testResult.total === 0 ? (
                <div class="muted-note">
                  No {testResult.runner} tests found for {selected.name}.
                </div>
              ) : (
                <>
                  <div class="test-summary">
                    <span class="decl-label">{testResult.runner}</span>
                    <span class="test-status test-status-passed">{testResult.passed} passed</span>
                    {testResult.failed > 0 && (
                      <span class="test-status test-status-failed">{testResult.failed} failed</span>
                    )}
                    {testResult.skipped > 0 && (
                      <span class="test-status test-status-skipped">
                        {testResult.skipped} skipped
                      </span>
                    )}
                  </div>
                  {testResult.tests.map((test, index) => (
                    <div
                      class={`style-declaration${test.status === 'failed' ? ' style-declaration-error' : ''}`}
                      key={`${test.name}:${String(index)}`}
                    >
                      <div class="decl-header">
                        <span class="decl-label">{test.name}</span>
                        <span class={`test-status test-status-${test.status}`}>{test.status}</span>
                      </div>
                      {test.durationMs !== undefined && (
                        <span class="decl-source">{Math.round(test.durationMs)} ms</span>
                      )}
                      {test.message && <pre class="test-message">{test.message}</pre>}
                      {test.file && <span class="decl-file">{test.file}</span>}
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function RouteChips({ routes }: { routes: readonly string[] | undefined }) {
  if (!routes || routes.length === 0) return null;
  const { shown, more } = routeChips(routes);
  return (
    <span class="route-chips" title={routes.join(', ')}>
      {shown.map((route) => (
        <span class="route-chip" key={route}>
          {route}
        </span>
      ))}
      {more > 0 && <span class="route-chip">+{more}</span>}
    </span>
  );
}

interface SweepPanelProps {
  settings: { routes: string[]; maxRoutes: number };
  progress: SweepProgress;
  results: ReadonlyMap<string, RouteResult>;
  discovered: readonly string[];
  findingCount: number;
  disabled: boolean;
  onSweep(): void;
  onAbort(): void;
  onClear(): void;
}

function SweepPanel(props: SweepPanelProps) {
  const { progress, results, settings } = props;
  const running = progress.phase === 'running';
  const measured = [...results.keys()].sort();
  const pending = [...new Set([...settings.routes, ...props.discovered])]
    .filter((route) => !results.has(route))
    .sort();
  const rows = [...measured, ...pending].slice(0, MAX_ROUTE_ROWS);
  const hidden = measured.length + pending.length - rows.length;

  return (
    <div class="sweep-panel">
      <div class="sweep-actions">
        {running ? (
          <button type="button" class="chip" onClick={props.onAbort}>
            Abort
          </button>
        ) : (
          <button
            type="button"
            class="chip"
            onClick={props.onSweep}
            disabled={props.disabled}
            title={
              props.disabled
                ? 'Switch to App mode and wait for the runtime agent to connect to sweep routes.'
                : 'Visit routes in the preview and measure each one. Nothing is clicked or submitted.'
            }
          >
            Sweep routes
          </button>
        )}
        <button
          type="button"
          class="chip is-off"
          onClick={props.onClear}
          disabled={running || measured.length === 0}
        >
          Clear
        </button>
      </div>
      <span class="sweep-summary" role="status">
        {running
          ? `Sweeping ${progress.done + 1} of ${progress.total}: ${progress.current ?? ''}`
          : progress.phase === 'aborted'
            ? `Sweep aborted after ${progress.done} of ${progress.total} routes.`
            : progress.phase === 'done'
              ? `Swept ${progress.done} ${progress.done === 1 ? 'route' : 'routes'}.`
              : 'Routes you visit are measured automatically.'}
        {measured.length > 0 &&
          ` ${measured.length} measured · ${props.findingCount} ${props.findingCount === 1 ? 'finding' : 'findings'}.`}
        {progress.skipped.length > 0 &&
          ` No measurements from ${progress.skipped.join(', ')} within ${ROUTE_TIMEOUT_MS / 1000} s per route (timed out).`}
        {Object.keys(progress.redirects).length > 0 &&
          ` Redirects: ${Object.entries(progress.redirects)
            .map(([from, to]) => `${from} → ${to}`)
            .join(', ')}.`}
      </span>
      {rows.length > 0 && (
        <ul class="sweep-routes">
          {rows.map((route) => {
            const result = results.get(route);
            return (
              <li key={route} class="sweep-route">
                <span class="route-chip">{route}</span>
                <span class="sweep-route-count">
                  {result
                    ? `${result.diagnostics.length} ${result.diagnostics.length === 1 ? 'finding' : 'findings'}`
                    : 'not measured'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {hidden > 0 && <span class="sweep-summary">+{hidden} more routes</span>}
    </div>
  );
}
