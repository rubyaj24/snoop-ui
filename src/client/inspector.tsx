import type { RefObject } from 'preact';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { ElementDetail, MeasuredElement } from '@snoopui/core/runtime/protocol.js';
import {
  OVERFLOW_TABS,
  PRIMARY_TABS,
  isOverflowTab,
  moreLabel,
  tabLabel,
  type InspectorTab,
} from './inspector-tabs.js';
import {
  DEFAULT_SWEEP,
  type ComponentTestResult,
  type ScanSnapshot,
  type SessionInfo,
} from './api.js';
import { diagnosticTitle, formatLocation, sourceLabel, type StyleCard } from './insights.js';
import { findingKey, routeChips } from './sweep.js';
import { StatesPanel } from './states-panel.js';
import { CascadeView } from './cascade-view.js';
import { ImpactView } from './impact-view.js';
import type { RouteResult, SweepProgress, ViewMode } from './types.js';

const MAX_STYLE_CARDS = 12;
const MAX_ROUTE_ROWS = 20;

export interface InspectorProps {
  session: SessionInfo | null;
  snapshot: ScanSnapshot | null;
  styles: StyleIndex | null;
  selected: ComponentNode | null;
  sourceKinds: string[];
  usageLabel: string;
  usageCount: number;
  inspectorTab: InspectorTab;
  setInspectorTab(tab: InspectorTab): void;
  moreOpen: boolean;
  setMoreOpen: Dispatch<StateUpdater<boolean>>;
  moreRef: RefObject<HTMLDivElement | null>;
  selectedIssues: number;
  selectedDiagnostics: Diagnostic[];
  activeDetail: ElementDetail | null;
  detail: ElementDetail | null;
  agentConnected: boolean;
  viewMode: ViewMode;
  showBoxModel: boolean;
  selectedSources: string[];
  styleCards: StyleCard[];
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
  selectionSrcs: string[];
  elements: MeasuredElement[];
  socket: WebSocket | null;
  handleViewportChange(width: number): void;
  viewportWidth: number;
}

export function Inspector({
  session,
  snapshot,
  styles,
  selected,
  sourceKinds,
  usageLabel,
  usageCount,
  inspectorTab,
  setInspectorTab,
  moreOpen,
  setMoreOpen,
  moreRef,
  selectedIssues,
  selectedDiagnostics,
  activeDetail,
  detail,
  agentConnected,
  viewMode,
  showBoxModel,
  selectedSources,
  styleCards,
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
  selectionSrcs,
  elements,
  socket,
  handleViewportChange,
  viewportWidth,
}: InspectorProps) {
  return (
    <aside class="inspector" aria-label="Component properties">
      <div class="inspector-heading">
        <span class="inspector-title">Properties</span>
        <span class="inspector-subtitle">
          {selected
            ? [selected.name, ...sourceKinds, usageLabel].join(' · ')
            : 'Select a component'}
        </span>
      </div>

      <div class="tabs" role="tablist" aria-label="Inspector sections">
        {PRIMARY_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === id}
            class={inspectorTab === id ? 'tab is-active' : 'tab'}
            onClick={() => setInspectorTab(id)}
          >
            {tabLabel(id, selectedIssues)}
          </button>
        ))}
        <div class="tab-more" ref={moreRef}>
          <button
            type="button"
            role="tab"
            aria-selected={isOverflowTab(inspectorTab)}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            class={isOverflowTab(inspectorTab) ? 'tab is-active' : 'tab'}
            onClick={() => setMoreOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && !moreOpen) {
                event.preventDefault();
                setMoreOpen(true);
              }
            }}
          >
            {moreLabel(inspectorTab)}
            <span class="tab-caret" aria-hidden="true">
              ▾
            </span>
          </button>
          {moreOpen && (
            <div
              class="tab-menu"
              role="menu"
              aria-label="More inspector sections"
              onKeyDown={(event) => {
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
                );
                const index = items.indexOf(document.activeElement as HTMLElement);
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  items[(index + 1) % items.length]?.focus();
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  items[(index - 1 + items.length) % items.length]?.focus();
                }
              }}
            >
              {OVERFLOW_TABS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  class={inspectorTab === id ? 'tab-menu-item is-active' : 'tab-menu-item'}
                  onClick={() => {
                    setInspectorTab(id);
                    setMoreOpen(false);
                  }}
                >
                  {tabLabel(id)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {inspectorTab === 'props' && (
        <div class="style-declarations">
          {!selected ? (
            <div class="muted-note">Select a component.</div>
          ) : (
            <>
              <span class="section-title">Declared props</span>
              {selected.props.length === 0 ? (
                <div class="muted-note">{selected.name} takes no declared props.</div>
              ) : (
                selected.props.map((prop) => (
                  <div class="style-declaration" key={prop.name}>
                    <div class="decl-header">
                      <span class="decl-label">{prop.name}</span>
                      <span class="decl-value">{prop.required ? 'required' : 'optional'}</span>
                    </div>
                    {prop.type && <span class="decl-token">{prop.type}</span>}
                    {prop.defaultValue !== undefined && (
                      <span class="decl-source">Default · {prop.defaultValue}</span>
                    )}
                  </div>
                ))
              )}
              <span class="section-title">Runtime</span>
              {activeDetail ? (
                <div class="style-declaration">
                  <div class="decl-header">
                    <span class="decl-label">&lt;{activeDetail.tag}&gt;</span>
                    <span class="decl-value">
                      {Math.round(activeDetail.rect.width)} × {Math.round(activeDetail.rect.height)}
                    </span>
                  </div>
                  {['display', 'color', 'background-color', 'font-size', 'border-radius']
                    .filter((property) => activeDetail.style[property])
                    .map((property) => (
                      <div class="decl-header" key={property}>
                        <span class="decl-source">{property}</span>
                        <span class="decl-value">{activeDetail.style[property]}</span>
                      </div>
                    ))}
                  <span class="decl-file">
                    &lt;{activeDetail.tag}&gt; · {activeDetail.src.split('/').pop()}
                  </span>
                </div>
              ) : (
                <div class="muted-note">
                  {agentConnected
                    ? `${selected.name} is not rendered in the current ${viewMode === 'canvas' ? 'canvas' : 'page'}.`
                    : 'Waiting for the canvas to connect.'}
                </div>
              )}
              <span class="section-title">Component</span>
              <div class="style-declaration">
                <div class="decl-header">
                  <span class="decl-label">{selected.name}</span>
                  <span class="decl-value">{selected.exportName ?? 'default'}</span>
                </div>
                <span class="decl-file">
                  {formatLocation({
                    file: selected.file,
                    line: selected.loc?.start.line ?? 1,
                  })}
                </span>
                <span class="decl-source">{usageLabel}</span>
              </div>
            </>
          )}
        </div>
      )}

      {inspectorTab === 'styles' && (
        <div class="style-declarations">
          {showBoxModel && activeDetail && <BoxModel detail={activeDetail} />}
          {!activeDetail ? (
            <div class="muted-note">
              {selectedSources.length === 0
                ? agentConnected
                  ? `${selected?.name ?? 'This component'} is not rendered on the current page. Navigate the preview to a page that uses it.`
                  : 'Waiting for the app preview to connect.'
                : 'Reading element styles…'}
            </div>
          ) : styleCards.length === 0 ? (
            <div class="muted-note">
              No author styles were traced for this element. Use Inspect to pick another element.
            </div>
          ) : (
            <>
              {styleCards.slice(0, MAX_STYLE_CARDS).map((card) => (
                <StyleCardView key={card.key} card={card} usageCount={usageCount} />
              ))}
              {styleCards.length > MAX_STYLE_CARDS && (
                <div class="muted-note">
                  +{styleCards.length - MAX_STYLE_CARDS} more declarations
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectorTab === 'issues' && (
        <div class="style-declarations">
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
          {selectedDiagnostics.length === 0 ? (
            <div class="muted-note">No issues found for {selected?.name ?? 'this component'}.</div>
          ) : (
            selectedDiagnostics.map((diagnostic) => (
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
        </div>
      )}

      {inspectorTab === 'tests' && (
        <div class="style-declarations">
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

      {inspectorTab === 'states' && (
        <StatesPanel
          selectedSources={selectionSrcs}
          elements={elements}
          socket={socket}
          onViewportChange={handleViewportChange}
          currentViewport={viewportWidth}
        />
      )}

      {inspectorTab === 'cascade' && (
        <CascadeView
          manifest={snapshot?.manifest ?? null}
          styleIndex={styles}
          selectedSources={selectionSrcs}
          elements={elements}
          detail={detail}
        />
      )}

      {inspectorTab === 'impact' && (
        <ImpactView manifest={snapshot?.manifest ?? null} styleIndex={styles} />
      )}

      <div class="mvp-notice">
        <span>MVP · Snoop is read-only; nothing here changes your source.</span>
        <span class="link">Apply to source is planned for v1.</span>
      </div>
    </aside>
  );
}

function RouteChips({ routes }: { routes: readonly string[] | undefined }) {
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
            title="Visit routes in the preview and measure each one. Nothing is clicked or submitted."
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
          ` No measurements from ${progress.skipped.join(', ')} (timed out).`}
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

function StyleCardView({ card, usageCount }: { card: StyleCard; usageCount: number }) {
  const { source, issue } = card;
  const fromLabel =
    source.kind === 'inline'
      ? 'from style attribute in'
      : source.kind === 'tailwind'
        ? 'from utility class in'
        : `from ${card.selector ?? sourceLabel(source)} in`;
  const affects = source.kind === 'css-module' || source.kind === 'stylesheet';

  return (
    <div class={issue ? 'style-declaration style-declaration-error' : 'style-declaration'}>
      <div class="decl-header">
        <span class="decl-label">{card.title}</span>
        <span class="decl-value">{card.value}</span>
      </div>
      {card.token ? (
        <span class="decl-token">Token · {card.token}</span>
      ) : issue ? (
        <span class="decl-token">
          Hardcoded{issue.fix ? ` · use ${issue.fix.text}` : ` · ${diagnosticTitle(issue)}`}
        </span>
      ) : null}
      {card.computed && <span class="decl-source">Computed · {card.computed}</span>}
      <span class="decl-source">{fromLabel}</span>
      <span class="decl-file">{formatLocation(source)}</span>
      {affects && usageCount > 0 && (
        <span class="decl-affects">
          affects {usageCount} {usageCount === 1 ? 'place' : 'places'}
        </span>
      )}
      {issue && <span class="decl-near-match">{issue.message}</span>}
    </div>
  );
}

function BoxModel({ detail }: { detail: ElementDetail }) {
  const sides = (prefix: string, suffix = ''): string =>
    ['top', 'right', 'bottom', 'left']
      .map((side) => (detail.style[`${prefix}-${side}${suffix}`] ?? '0px').replace(/px$/, ''))
      .join(' ');

  return (
    <div class="style-declaration">
      <div class="decl-header">
        <span class="decl-label">Box model</span>
        <span class="decl-value">
          {Math.round(detail.rect.width)} × {Math.round(detail.rect.height)}
        </span>
      </div>
      <dl class="box-model">
        <dt>margin</dt>
        <dd>{sides('margin')}</dd>
        <dt>border</dt>
        <dd>{sides('border', '-width')}</dd>
        <dt>padding</dt>
        <dd>{sides('padding')}</dd>
      </dl>
      <span class="decl-source">
        &lt;{detail.tag}&gt; · {detail.src.split('/').pop()}
      </span>
    </div>
  );
}
