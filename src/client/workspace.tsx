import type { RefObject } from 'preact';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { SessionInfo } from './api.js';
import { Icons } from './icons.js';
import type { SweepProgress, ViewMode } from './types.js';

export interface WorkspaceProps {
  session: SessionInfo | null;
  viewMode: ViewMode;
  setViewMode(mode: ViewMode): void;
  iframeRef: RefObject<HTMLIFrameElement | null>;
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
  showBoxModel: boolean;
  setShowBoxModel: Dispatch<StateUpdater<boolean>>;
  showSkeleton: boolean;
  setShowSkeleton: Dispatch<StateUpdater<boolean>>;
  isolated: boolean;
  toggleIsolated(): void;
  inspectEnabled: boolean;
  toggleInspect(): void;
  agentConnected: boolean;
  sweepProgress: SweepProgress;
  canvasNotice: string | null;
}

export function Workspace({
  session,
  viewMode,
  setViewMode,
  iframeRef,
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
  showBoxModel,
  setShowBoxModel,
  showSkeleton,
  setShowSkeleton,
  isolated,
  toggleIsolated,
  inspectEnabled,
  toggleInspect,
  agentConnected,
  sweepProgress,
  canvasNotice,
}: WorkspaceProps) {
  return (
    <div class="preview-workspace surface-light">
      <div class="preview-toolbar">
        <div class="toolbar-tabs" role="tablist" aria-label="Canvas mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'canvas'}
            class={viewMode === 'canvas' ? 'toolbar-tab is-active' : 'toolbar-tab'}
            disabled={session?.canvas === false}
            onClick={() => setViewMode('canvas')}
            title={
              session?.canvas === false
                ? 'Isolated canvas requires the Vite adapter'
                : 'Render the selected component in isolation'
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
          <button
            type="button"
            class={showBoxModel ? 'chip' : 'chip is-off'}
            aria-pressed={showBoxModel}
            onClick={() => setShowBoxModel(!showBoxModel)}
          >
            <span class="chip-dot" aria-hidden="true" />
            Box model
          </button>
          <button
            type="button"
            class={showSkeleton ? 'chip' : 'chip is-off'}
            aria-pressed={showSkeleton}
            onClick={() => setShowSkeleton(!showSkeleton)}
          >
            <span class="chip-dot" aria-hidden="true" />
            Skeleton
          </button>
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
              <span class="chip-dot" aria-hidden="true" />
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
            <span class="chip-dot" aria-hidden="true" />
            Inspect
          </button>
        </div>
      </div>

      {canvasNotice && (
        <div class="canvas-notice" role="status">
          {canvasNotice}
        </div>
      )}

      <div class="live-canvas">
        {session ? (
          <iframe
            key={viewMode}
            ref={iframeRef}
            class="preview-frame"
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
