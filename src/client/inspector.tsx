import { useEffect, useState, type Dispatch, type StateUpdater } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { ElementDetail, MeasuredElement } from '@snoopui/core/runtime/protocol.js';
import { ProvidersPanel } from './providers-panel.js';
import type { CanvasIsolationResult, ComponentIsolation } from './providers-model.js';
import { selectionState, tabLabel, type InspectorTab } from './inspector-tabs.js';
import { INSPECTOR_SECTIONS, sectionForTab, sectionLabel } from './workspace-layout.js';
import type { DrawerTab } from './workspace-layout.js';
import type { ScanSnapshot } from './api.js';
import type { SkeletonRow, TokenCategory, TokenStat } from './insights.js';
import { diagnosticTitle, formatLocation, sourceLabel, type StyleCard } from './insights.js';
import { findingKey } from './sweep.js';
import { detailWaitMessage, waitingForPreview, type DetailWait } from './stuck.js';
import { RouteChips } from './drawer.js';
import { StatesPanel } from './states-panel.js';
import type { ScenariosProps } from './scenarios-ui.js';
import { PropControls } from './prop-controls.js';
import type { CanvasPropsApi } from './use-canvas-props.js';
import type { CompareStatesApi } from './use-compare-states.js';
import type { ScenariosApi } from './use-scenarios.js';
import { lazyView } from './lazy-view.js';
import type { ViewMode } from './types.js';
import type { CallSite } from './component-usages.js';
import { copyText, formatAgentHandoff } from './agent-handoff.js';
import { Icons } from './icons.js';
import type { ComponentChildren } from 'preact';

// The Cascade and Impact tabs are separate chunks, fetched when first opened.
const ScenariosCard = lazyView<ScenariosProps>(
  () => import('./scenarios-ui.js').then((m) => m.ScenariosCard),
  'saved scenarios',
);

const CascadeView = lazyView(
  () => import('./cascade-view.js').then((m) => m.CascadeView),
  'the cascade',
);
const ImpactView = lazyView(
  () => import('./impact-view.js').then((m) => m.ImpactView),
  'the impact view',
);

const MAX_STYLE_CARDS = 12;

export interface InspectorProps {
  /** The Storybook tab's panel; replaces the Props view while the tab is open. */
  storybookPanel?: ComponentChildren | null;
  /** Args of the story the canvas renders; set only while a story is on the canvas. */
  storyArgs?: Readonly<Record<string, unknown>>;
  snapshot: ScanSnapshot | null;
  styles: StyleIndex | null;
  selected: ComponentNode | null;
  sourceKinds: string[];
  usageLabel: string;
  usageCount: number;
  selectedLine: number | undefined;
  editorHref: string | null;
  callSites: CallSite[];
  siteHref(site: CallSite): string | null;
  instances: MeasuredElement[];
  instanceIndex: number;
  stepInstance(direction: 1 | -1): void;
  skeleton: SkeletonRow[];
  showSkeleton: boolean;
  setShowSkeleton: Dispatch<StateUpdater<boolean>>;
  inspectorTab: InspectorTab;
  setInspectorTab(tab: InspectorTab): void;
  openDrawer(tab: DrawerTab): void;
  selectedIssues: number;
  selectedDiagnostics: Diagnostic[];
  activeDetail: ElementDetail | null;
  detail: ElementDetail | null;
  agentConnected: boolean;
  /** True once the preview has been missing long enough to explain why. */
  connectHintDue: boolean;
  detailWait: DetailWait;
  onRetry(): void;
  viewMode: ViewMode;
  showBoxModel: boolean;
  setShowBoxModel: Dispatch<StateUpdater<boolean>>;
  selectedSources: string[];
  styleCards: StyleCard[];
  sweptRoutes: ReadonlyMap<string, string[]>;
  selectionSrcs: string[];
  elements: MeasuredElement[];
  socket: WebSocket | null;
  handleViewportChange(width: number): void;
  viewportWidth: number;
  foundationToken: TokenStat | undefined;
  tokenList: TokenStat[];
  tokenFilter: TokenCategory | null;
  setTokenFilter: Dispatch<StateUpdater<TokenCategory | null>>;
  isolation: ComponentIsolation | undefined;
  isolationLoaded: boolean;
  canvasResult: CanvasIsolationResult | null;
  onUseAppView(): void;
  /** Prop overrides for the isolated canvas (preview only). */
  propOverrides: CanvasPropsApi;
  /** Reproducible states of the selected component and the compare selection. */
  compare: CompareStatesApi;
  /** Saved scenarios of the selected component; absent outside the canvas view. */
  scenarios?: ScenariosApi | undefined;
  /** Placeholder props the canvas URL already carries. */
  canvasPlaceholders: Readonly<Record<string, unknown>> | undefined;
}

export function Inspector({
  storybookPanel,
  storyArgs,
  snapshot,
  styles,
  selected,
  sourceKinds,
  usageLabel,
  usageCount,
  selectedLine,
  editorHref,
  callSites,
  siteHref,
  instances,
  instanceIndex,
  stepInstance,
  skeleton,
  showSkeleton,
  setShowSkeleton,
  inspectorTab,
  setInspectorTab,
  openDrawer,
  selectedIssues,
  selectedDiagnostics,
  activeDetail,
  detail,
  agentConnected,
  connectHintDue,
  detailWait,
  onRetry,
  viewMode,
  showBoxModel,
  setShowBoxModel,
  selectedSources,
  styleCards,
  sweptRoutes,
  selectionSrcs,
  elements,
  socket,
  handleViewportChange,
  viewportWidth,
  foundationToken,
  tokenList,
  tokenFilter,
  setTokenFilter,
  isolation,
  isolationLoaded,
  canvasResult,
  onUseAppView,
  propOverrides,
  compare,
  scenarios,
  canvasPlaceholders,
}: InspectorProps) {
  const state = selectionState(selected !== null, activeDetail !== null);
  const section = sectionForTab(inspectorTab) ?? 'properties';
  const subTabs = INSPECTOR_SECTIONS.find((item) => item.id === section)?.tabs ?? [];

  return (
    <aside class="inspector" aria-label="Component properties">
      <div class="inspector-heading">
        <div class="inspector-identity">
          <span class="inspector-title">{selected?.name ?? 'No selection'}</span>
          <span class="inspector-subtitle">
            {selected ? [...sourceKinds, usageLabel].join(' · ') : 'Select a component'}
          </span>
        </div>
      </div>

      <div class="tabs" role="tablist" aria-label="Inspector sections">
        {INSPECTOR_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={section === item.id}
            class={section === item.id ? 'tab is-active' : 'tab'}
            onClick={() => {
              if (section !== item.id && item.tabs[0]) setInspectorTab(item.tabs[0]);
            }}
          >
            {sectionLabel(item.id, selectedIssues)}
          </button>
        ))}
      </div>

      {subTabs.length > 1 && (
        <div class="segmented" role="group" aria-label={`${section} views`}>
          {subTabs.map((id) => (
            <button
              key={id}
              type="button"
              class={inspectorTab === id ? 'segmented-item is-active' : 'segmented-item'}
              aria-pressed={inspectorTab === id}
              onClick={() => setInspectorTab(id)}
            >
              {tabLabel(id)}
            </button>
          ))}
        </div>
      )}

      {inspectorTab === 'props' && storybookPanel}

      {inspectorTab === 'props' && storybookPanel && selected && storyArgs && (
        <div class="style-declarations">
          <PropControls
            key={selected.id}
            selected={selected}
            isolation={isolation}
            placeholders={undefined}
            storyArgs={storyArgs}
            classes={activeDetail?.classes ?? []}
            api={propOverrides}
            canvasActive={viewMode === 'canvas'}
          />
        </div>
      )}

      {inspectorTab === 'props' && !storybookPanel && (
        <div class="style-declarations">
          {!selected ? (
            <div class="muted-note">Select a component to see its props.</div>
          ) : (
            <>
              <PropControls
                key={selected.id}
                selected={selected}
                isolation={isolation}
                placeholders={canvasPlaceholders}
                classes={activeDetail?.classes ?? []}
                api={propOverrides}
                canvasActive={viewMode === 'canvas'}
              />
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
                    : waitingForPreview('canvas', connectHintDue)}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectorTab === 'providers' && (
        <ProvidersPanel
          selected={selected}
          isolation={isolation}
          result={canvasResult}
          loaded={isolationLoaded}
          onUseAppView={onUseAppView}
        />
      )}

      {inspectorTab === 'tokens' && (
        <div class="style-declarations">
          {foundationToken ? (
            <div class="foundation-card">
              <span class="foundation-token">{foundationToken.name}</span>
              <span class="foundation-usage">
                {foundationToken.value}
                {foundationToken.references > 0 &&
                  ` · ${foundationToken.references} CSS ${foundationToken.references === 1 ? 'reference' : 'references'}`}
              </span>
              {foundationToken.hardcoded > 0 && (
                <span class="foundation-conflict">
                  {foundationToken.hardcoded} hardcoded{' '}
                  {foundationToken.hardcoded === 1 ? 'match' : 'matches'}
                </span>
              )}
            </div>
          ) : (
            <div class="muted-note">
              {tokenList.length === 0 ? 'No design tokens found.' : 'No tokens in this group.'}
            </div>
          )}
          <div class="foundation-links">
            {(['colors', 'typography'] as const).map((category) => (
              <button
                key={category}
                type="button"
                class={tokenFilter === category ? 'link-button is-active' : 'link-button'}
                aria-pressed={tokenFilter === category}
                onClick={() => setTokenFilter(tokenFilter === category ? null : category)}
              >
                {category === 'colors' ? 'Colors' : 'Typography'}
              </button>
            ))}
          </div>
        </div>
      )}

      {inspectorTab === 'code' && (
        <div class="style-declarations">
          {!selected ? (
            <div class="muted-note">Select a component to see its source.</div>
          ) : (
            <>
              <div class="style-declaration">
                <div class="decl-header">
                  <span class="decl-label">Source</span>
                  <span class="decl-value">{selected.exportName ?? 'default'}</span>
                </div>
                <span class="decl-file">
                  {formatLocation({ file: selected.file, line: selectedLine ?? 1 })}
                </span>
                {editorHref ? (
                  <a class="btn" href={editorHref}>
                    Open in editor
                  </a>
                ) : (
                  <button
                    type="button"
                    class="btn"
                    disabled
                    title="Set the `editor` option in snoop.config.ts to enable this"
                  >
                    Open in editor
                  </button>
                )}
              </div>
              <div class="panel-toggles">
                <PanelToggle
                  label="Skeleton"
                  icon={Icons.skeleton}
                  title="Show the selected component's tagged elements and their lines"
                  on={showSkeleton}
                  onToggle={() => setShowSkeleton((value) => !value)}
                />
              </div>
              {showSkeleton && (
                <div class="skeleton-panel">
                  <span class="section-title">Skeleton</span>
                  <div class="skeleton-desc">
                    {skeleton.length} tagged {skeleton.length === 1 ? 'element' : 'elements'}
                  </div>
                  <div class="skeleton-diagram">
                    {skeleton.length === 0 ? (
                      <div class="skeleton-row">
                        {agentConnected
                          ? 'This component is not rendered on the current page.'
                          : waitingForPreview('app', connectHintDue)}
                      </div>
                    ) : (
                      skeleton.slice(0, 5).map((row) => (
                        <div
                          key={row.src}
                          class={
                            row.src === selectionSrcs[0] ? 'skeleton-row is-focus' : 'skeleton-row'
                          }
                        >
                          {`<${row.tag}> · line ${row.line}`}
                        </div>
                      ))
                    )}
                    {skeleton.length > 5 && (
                      <div class="skeleton-row">+{skeleton.length - 5} more</div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectorTab === 'usages' && (
        <div class="style-declarations">
          {!selected ? (
            <div class="muted-note">Select a component to see where it is used.</div>
          ) : (
            <>
              <span class="section-title">Definition</span>
              <div class="style-declaration">
                <span class="decl-file">
                  {formatLocation({ file: selected.file, line: selectedLine ?? 1 })}
                </span>
                {editorHref && (
                  <a class="link-button" href={editorHref}>
                    Reveal source
                  </a>
                )}
              </div>
              <span class="section-title">Call sites · {callSites.length}</span>
              {callSites.length === 0 ? (
                <div class="muted-note">
                  No JSX call sites found for {selected.name}. It may be rendered by a router, lazy
                  import, or other dynamic code.
                </div>
              ) : (
                callSites.map((site) => {
                  const href = siteHref(site);
                  const label = formatLocation({ file: site.file, line: site.line });
                  return (
                    <div class="style-declaration" key={`${site.file}:${site.line}:${site.col}`}>
                      <div class="decl-header">
                        <span class="decl-label">{site.fromName ?? 'Module level'}</span>
                        <span class="decl-value">col {site.col}</span>
                      </div>
                      {href ? (
                        <a class="decl-file" href={href} title="Open in editor">
                          {label}
                        </a>
                      ) : (
                        <span class="decl-file">{label}</span>
                      )}
                    </div>
                  );
                })
              )}
              <span class="section-title">Rendered instances · {instances.length}</span>
              {instances.length === 0 ? (
                <div class="muted-note">
                  {agentConnected
                    ? `${selected.name} is not rendered in the current ${viewMode === 'canvas' ? 'canvas' : 'page'}.`
                    : waitingForPreview('preview', connectHintDue)}
                </div>
              ) : (
                <div class="style-declaration">
                  <div class="decl-header">
                    <span class="decl-label">
                      {instanceIndex < 0
                        ? 'None selected'
                        : `${instanceIndex + 1} of ${instances.length}`}
                    </span>
                    <span class="decl-value">
                      <button
                        type="button"
                        class="link-button"
                        aria-label="Previous instance"
                        onClick={() => stepInstance(-1)}
                      >
                        Prev
                      </button>{' '}
                      <button
                        type="button"
                        class="link-button"
                        aria-label="Next instance"
                        onClick={() => stepInstance(1)}
                      >
                        Next
                      </button>
                    </span>
                  </div>
                  {instances[instanceIndex] && (
                    <span class="decl-source">
                      {Math.round(instances[instanceIndex].rect.width)} ×{' '}
                      {Math.round(instances[instanceIndex].rect.height)} at (
                      {Math.round(instances[instanceIndex].rect.x)},{' '}
                      {Math.round(instances[instanceIndex].rect.y)})
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {inspectorTab === 'styles' && (
        <div class="style-declarations">
          <div class="panel-toggles">
            <PanelToggle
              label="Box model"
              icon={Icons.boxModel}
              title="Show margin, border and padding for the selected element"
              on={showBoxModel}
              onToggle={() => setShowBoxModel((value) => !value)}
            />
          </div>
          {showBoxModel && activeDetail && <BoxModel detail={activeDetail} />}
          {!activeDetail ? (
            <div class="muted-note">
              {state === 'none'
                ? 'Select a component to see its styles.'
                : selectedSources.length === 0
                  ? agentConnected
                    ? `${selected?.name} is not rendered on the current page. Navigate the preview to a page that uses it.`
                    : waitingForPreview('app preview', connectHintDue)
                  : detailWaitMessage(detailWait, selected?.name ?? 'The component')}
              {((!agentConnected && connectHintDue) ||
                (agentConnected && detailWait !== 'reading')) && (
                <>
                  {' '}
                  <button type="button" class="link-button" onClick={onRetry}>
                    Retry
                  </button>
                </>
              )}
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
          {selected && selectedDiagnostics.length > 0 && (
            <CopyForAgent
              text={() =>
                formatAgentHandoff(
                  { name: selected.name, file: selected.file, line: selectedLine },
                  selectedDiagnostics,
                  (diagnostic) => sweptRoutes.get(findingKey(diagnostic)),
                )
              }
            />
          )}
          {selectedDiagnostics.length === 0 ? (
            <div class="muted-note">
              {selected
                ? `No issues found for ${selected.name}.`
                : 'Select a component to see its issues.'}
            </div>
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
          <div class="decl-source">
            Component tests and the route sweep are in the drawer.{' '}
            <button type="button" class="link-button" onClick={() => openDrawer('tests')}>
              Open tests
            </button>{' '}
            <button type="button" class="link-button" onClick={() => openDrawer('diagnostics')}>
              Open sweep
            </button>
          </div>
        </div>
      )}

      {inspectorTab === 'states' && (
        <StatesPanel
          selectedSources={selectionSrcs}
          detail={activeDetail}
          socket={socket}
          onViewportChange={handleViewportChange}
          currentViewport={viewportWidth}
          compare={compare}
          componentSelected={!!selected}
        />
      )}

      {inspectorTab === 'scenarios' &&
        (scenarios ? (
          <div class="states-panel">
            <ScenariosCard scenarios={scenarios} />
          </div>
        ) : (
          <div class="muted-note">
            Saved scenarios are available for a selected component in the Canvas view.
          </div>
        ))}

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

      <div class="inspector-note">
        <span>Read-only: Snoop never changes your source files.</span>
      </div>
    </aside>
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

/**
 * Copies the selected component's findings as a plain-text brief for a coding
 * agent or an issue tracker. Nothing leaves the machine except through the
 * user's own paste.
 */
function CopyForAgent({ text }: { text: () => string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const timer = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  return (
    <div class="agent-handoff">
      <button
        type="button"
        class="chip"
        title="Copy these findings as a brief you can paste into a coding agent or an issue"
        onClick={() => {
          void copyText(text()).then((ok) => setState(ok ? 'copied' : 'failed'));
        }}
      >
        <span class="chip-dot" aria-hidden="true" />
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy for agent'}
      </button>
      <span class="visually-hidden" role="status">
        {state === 'copied'
          ? 'Findings copied to the clipboard'
          : state === 'failed'
            ? 'Could not copy'
            : ''}
      </span>
    </div>
  );
}

/** A chip that shows or hides an optional block inside an Inspector section. */
function PanelToggle({
  label,
  title,
  icon,
  on,
  onToggle,
}: {
  label: string;
  title: string;
  icon: ComponentChildren;
  on: boolean;
  onToggle(): void;
}) {
  return (
    <button
      type="button"
      class={on ? 'chip' : 'chip is-off'}
      aria-pressed={on}
      title={title}
      onClick={onToggle}
    >
      {icon}
      {label}
    </button>
  );
}
