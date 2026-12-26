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
import type { ScanSnapshot } from './api.js';
import type { SkeletonRow, TokenCategory, TokenStat } from './insights.js';
import { diagnosticTitle, formatLocation, sourceLabel, type StyleCard } from './insights.js';
import { findingKey } from './sweep.js';
import { RouteChips } from './drawer.js';
import { StatesPanel } from './states-panel.js';
import { CascadeView } from './cascade-view.js';
import { ImpactView } from './impact-view.js';
import type { ViewMode } from './types.js';

const MAX_STYLE_CARDS = 12;

export interface InspectorProps {
  snapshot: ScanSnapshot | null;
  styles: StyleIndex | null;
  selected: ComponentNode | null;
  sourceKinds: string[];
  usageLabel: string;
  usageCount: number;
  selectedLine: number | undefined;
  editorHref: string | null;
  skeleton: SkeletonRow[];
  showSkeleton: boolean;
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
}

export function Inspector({
  snapshot,
  styles,
  selected,
  sourceKinds,
  usageLabel,
  usageCount,
  selectedLine,
  editorHref,
  skeleton,
  showSkeleton,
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
}: InspectorProps) {
  return (
    <aside class="inspector" aria-label="Component properties">
      <div class="inspector-heading">
        <div class="inspector-identity">
          <span class="inspector-title">{selected?.name ?? 'No selection'}</span>
          <span class="inspector-subtitle">
            {selected
              ? `${selected.file}${selectedLine ? `:${selectedLine}` : ''} · ${[...sourceKinds, usageLabel].join(' · ')}`
              : 'Select a component'}
          </span>
        </div>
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
              {showSkeleton && (
                <div class="skeleton-panel">
                  <span class="section-title">Skeleton</span>
                  <div class="skeleton-desc">
                    {selected.name} · {skeleton.length} tagged{' '}
                    {skeleton.length === 1 ? 'element' : 'elements'}
                  </div>
                  <div class="skeleton-diagram">
                    {skeleton.length === 0 ? (
                      <div class="skeleton-row">
                        {agentConnected
                          ? 'This component is not rendered on the current page.'
                          : 'Waiting for the app to connect.'}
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

          <span class="section-title">Design tokens</span>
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
