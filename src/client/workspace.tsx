import type { RefObject } from 'preact';
import { PREVIEW_FRAME_NAME, type SessionInfo } from './api.js';
import { Icons } from './icons.js';
import { canvasAvailable } from './workspace-layout.js';
import { canvasStatus, type ComponentIsolation } from './providers-model.js';
import type { SweepProgress, ViewMode } from './types.js';

export interface WorkspaceProps {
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
  isolation: ComponentIsolation | undefined;
}

export function Workspace({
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
  isolation,
}: WorkspaceProps) {
  const status = viewMode === 'canvas' ? canvasStatus(isolation) : null;
  return (
    <div class="preview-workspace surface-light">
      <div class="preview-toolbar">
        <div class="toolbar-tabs" role="tablist" aria-label="Canvas mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'canvas'}
            class={viewMode === 'canvas' ? 'toolbar-tab is-active' : 'toolbar-tab'}
            disabled={!canvasAvailable(session)}
            onClick={() => setViewMode('canvas')}
            title={
              canvasAvailable(session)
                ? 'Render the selected component in isolation'
                : 'Isolated canvas is not set up: on Next.js, run snoop init to add the canvas route'
            }
          >
            Canvas
          </button>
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

      {inspectEnabled && viewMode === 'inspector' && sweepProgress.phase !== 'running' && (
        <div class="canvas-notice" role="status">
          Inspect is on: clicks in the preview select elements instead of reaching your app. Turn
          Inspect off to use the app.
        </div>
      )}

      <div class="live-canvas">
        {status?.stageBadge && <span class="stage-badge">{status.stageBadge}</span>}
        {session ? (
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
