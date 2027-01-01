import type { ComponentChildren, RefObject } from 'preact';
import { PREVIEW_FRAME_NAME, type SessionInfo } from './api.js';
import { Icons } from './icons.js';
import { CANVAS_SLOW_NOTICE } from './stories-model.js';
import { canvasAvailable } from './workspace-layout.js';
import { canvasStatus, type ComponentIsolation } from './providers-model.js';
import type { SweepProgress, ViewMode } from './types.js';
import { lazyView } from './lazy-view.js';
import type { CompareGridProps } from './compare-grid.js';
import type { PreviewMode } from './use-compare-states.js';
import type { ScenariosProps } from './scenarios-ui.js';
import type { ScenariosApi } from './use-scenarios.js';

const ScenarioBar = lazyView<ScenariosProps>(
  () => import('./scenarios-ui.js').then((m) => m.ScenarioBar),
  'scenarios',
);

const CompareGrid = lazyView<CompareGridProps>(
  () => import('./compare-grid.js').then((m) => m.CompareGrid),
  'the compare grid',
);

/** Preview one / Compare states for a component with detected states. */
export interface WorkspaceCompare extends CompareGridProps {
  mode: PreviewMode;
  setMode(mode: PreviewMode): void;
}

/** The Storybook tab of the canvas. Absent when the dashboard has no story data. */
export interface WorkspaceStorybook {
  active: boolean;
  select(): void;
  leave(): void;
  /** Story chips and stage heading, shown under the toolbar. */
  header: ComponentChildren;
  /** Replaces the canvas when there is nothing to render (no Storybook, no stories). */
  stage: ComponentChildren | null;
}

export interface WorkspaceProps {
  storybook?: WorkspaceStorybook | undefined;
  session: SessionInfo | null;
  viewMode: ViewMode;
  setViewMode(mode: ViewMode): void;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  /** Preview width in px; 0 fills the available space. */
  viewportWidth: number;
  iframeUrl: string;
  setIframeUrl(url: string): void;
  iframeHistory: string[];
  iframeHistoryIndex: number;
  goBack(): void;
  goForward(): void;
  refreshIframe(): void;
  navigateIframe(url: string): void;
  handleIframeLoad(): void;
  previewSrc: string;
  isolated: boolean;
  toggleIsolated(): void;
  inspectEnabled: boolean;
  toggleInspect(): void;
  agentConnected: boolean;
  sweepProgress: SweepProgress;
  canvasNotice: string | null;
  /** The canvas has not reported ready yet; a calm status, not a failure. */
  canvasSlow: boolean;
  retryCanvas(): void;
  showApp(): void;
  isolation: ComponentIsolation | undefined;
  /** Present when the selected component has reproducible states. */
  compare?: WorkspaceCompare | undefined;
  /** Saved scenarios of the selected component. */
  scenarios?: ScenariosApi | undefined;
}

export function Workspace({
  storybook,
  session,
  viewMode,
  setViewMode,
  iframeRef,
  viewportWidth,
  iframeUrl,
  setIframeUrl,
  iframeHistory,
  iframeHistoryIndex,
  goBack,
  goForward,
  refreshIframe,
  navigateIframe,
  handleIframeLoad,
  previewSrc,
  isolated,
  toggleIsolated,
  inspectEnabled,
  toggleInspect,
  agentConnected,
  sweepProgress,
  canvasNotice,
  canvasSlow,
  retryCanvas,
  showApp,
  isolation,
  compare,
  scenarios,
}: WorkspaceProps) {
  const storybookActive = !!storybook?.active && viewMode === 'canvas';
  const status = viewMode === 'canvas' ? canvasStatus(isolation) : null;
  const comparing =
    !!compare && compare.mode === 'compare' && viewMode === 'canvas' && !storybookActive;
  return (
    <div class="preview-workspace surface-light">
      <div class="preview-toolbar">
        <div class="toolbar-tabs" role="tablist" aria-label="Canvas mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'canvas' && !storybookActive}
            class={
              viewMode === 'canvas' && !storybookActive ? 'toolbar-tab is-active' : 'toolbar-tab'
            }
            disabled={!canvasAvailable(session)}
            onClick={() => {
              storybook?.leave();
              setViewMode('canvas');
            }}
            title={
              canvasAvailable(session)
                ? 'Render the selected component in isolation'
                : 'Isolated canvas is not set up: on Next.js, run snoop init to add the canvas route'
            }
          >
            Canvas
          </button>
          {storybook && (
            <button
              type="button"
              role="tab"
              aria-selected={storybookActive}
              class={storybookActive ? 'toolbar-tab is-active' : 'toolbar-tab'}
              disabled={!canvasAvailable(session)}
              onClick={() => {
                storybook.select();
                setViewMode('canvas');
              }}
              title="Render the selected component's existing stories"
            >
              Storybook
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'inspector'}
            class={viewMode === 'inspector' ? 'toolbar-tab is-active' : 'toolbar-tab'}
            onClick={() => setViewMode('inspector')}
            title="Inspect the running app in context"
          >
            App
          </button>
        </div>
        {viewMode === 'inspector' && (
          <div class="toolbar-nav">
            <button
              type="button"
              class="nav-btn"
              aria-label="Back"
              disabled={iframeHistoryIndex <= 0}
              onClick={goBack}
              title="Back"
            >
              {Icons.back}
            </button>
            <button
              type="button"
              class="nav-btn"
              aria-label="Forward"
              disabled={iframeHistoryIndex >= iframeHistory.length - 1}
              onClick={goForward}
              title="Forward"
            >
              {Icons.forward}
            </button>
            <button
              type="button"
              class="nav-btn"
              aria-label="Refresh"
              onClick={refreshIframe}
              title="Refresh"
            >
              {Icons.refresh}
            </button>
            <input
              type="url"
              class="nav-url"
              value={iframeUrl || (session?.appUrl ?? '')}
              placeholder="Enter URL and press Enter"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  navigateIframe(e.currentTarget.value);
                }
              }}
              onChange={(e) => setIframeUrl(e.currentTarget.value)}
              aria-label="Page URL"
            />
          </div>
        )}
        <div class="toolbar-controls">
          {viewMode === 'inspector' && (
            <button
              type="button"
              class={isolated ? 'chip' : 'chip is-off'}
              onClick={toggleIsolated}
              disabled={!agentConnected}
              aria-pressed={isolated}
              title={
                agentConnected
                  ? 'Hide everything except the selected component'
                  : 'The runtime agent is not connected to the app yet'
              }
            >
              {Icons.isolate}
              Isolate
            </button>
          )}
          <button
            type="button"
            class={inspectEnabled ? 'chip' : 'chip is-off'}
            onClick={toggleInspect}
            disabled={!agentConnected || sweepProgress.phase === 'running'}
            aria-pressed={inspectEnabled}
            title={
              sweepProgress.phase === 'running'
                ? 'Disabled while a route sweep is running'
                : agentConnected
                  ? 'Click an element in the app to find its source'
                  : 'The runtime agent is not connected to the app yet'
            }
          >
            {Icons.inspect}
            {inspectEnabled && sweepProgress.phase === 'running' ? 'Inspect (paused)' : 'Inspect'}
          </button>
        </div>
      </div>

      {storybookActive && storybook?.header}

      {compare && viewMode === 'canvas' && !storybookActive && (
        <div class="compare-bar" role="group" aria-label="Preview mode">
          <button
            type="button"
            class={comparing ? 'story-chip' : 'story-chip is-active'}
            aria-pressed={!comparing}
            onClick={() => compare.setMode('one')}
          >
            Preview one
          </button>
          <button
            type="button"
            class={comparing ? 'story-chip is-active' : 'story-chip'}
            aria-pressed={comparing}
            onClick={() => compare.setMode('compare')}
          >
            Compare states
          </button>
          <span class="compare-hint">
            {compare.tiles.length} selected · Default available in Preview one
          </span>
        </div>
      )}

      {scenarios && viewMode === 'canvas' && !storybookActive && (
        <ScenarioBar scenarios={scenarios} />
      )}

      {status && (
        <div class="canvas-status" role="status" data-tone={status.tone}>
          <span class={status.tone === 'ok' ? 'badge badge-ok' : 'badge badge-warn'}>
            {status.tone === 'ok' ? '✓ ' : '⚠ '}
            {status.label}
          </span>
          {status.chain.length > 0 && <span class="canvas-chain">{status.chain.join(' → ')}</span>}
        </div>
      )}

      {canvasNotice && (
        <div class="canvas-notice" role="status">
          {canvasNotice}
        </div>
      )}

      {canvasSlow && (
        <div class="canvas-notice" role="status" data-testid="canvas-slow">
          {CANVAS_SLOW_NOTICE}{' '}
          <button type="button" class="link-button" onClick={showApp}>
            Switch to App
          </button>{' '}
          <button type="button" class="link-button" onClick={retryCanvas}>
            Retry
          </button>
        </div>
      )}

      {inspectEnabled && viewMode === 'inspector' && sweepProgress.phase !== 'running' && (
        <div class="canvas-notice" role="status">
          Inspect is on: clicks in the preview select elements instead of reaching your app. Turn
          Inspect off to use the app.
        </div>
      )}

      <div class="live-canvas">
        {status?.stageBadge && !comparing && <span class="stage-badge">{status.stageBadge}</span>}
        {storybookActive && storybook?.stage ? (
          <div class="story-stage">{storybook.stage}</div>
        ) : comparing && compare ? (
          <div class="story-stage">
            <CompareGrid
              src={compare.src}
              componentId={compare.componentId}
              tiles={compare.tiles}
              unfilled={compare.unfilled}
              badge={status?.stageBadge ?? undefined}
            />
          </div>
        ) : session ? (
          <iframe
            key={viewMode}
            ref={iframeRef}
            name={PREVIEW_FRAME_NAME}
            class="preview-frame"
            style={viewportWidth > 0 ? { width: `${viewportWidth}px` } : undefined}
            title={viewMode === 'canvas' ? 'Isolated component canvas' : 'Live app preview'}
            src={previewSrc}
            onLoad={handleIframeLoad}
          />
        ) : (
          <div class="canvas-empty">Loading preview…</div>
        )}
      </div>
    </div>
  );
}
