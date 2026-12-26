import type { RefObject } from 'preact';
import type { Dispatch, StateUpdater } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { SessionInfo } from './api.js';
import { diagnosticTitle, formatLocation, type SkeletonRow } from './insights.js';
import { Icons } from './icons.js';
import type { SweepProgress, ViewMode } from './types.js';

export interface WorkspaceProps {
  session: SessionInfo | null;
  selected: ComponentNode | null;
  selectedLine: number | undefined;
  usageLabel: string;
  editorHref: string | null;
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
  primaryIssue: Diagnostic | undefined;
  selectedIssues: number;
  skeleton: SkeletonRow[];
  selectionSrcs: string[];
}

export function Workspace({
  session,
  selected,
  selectedLine,
  usageLabel,
  editorHref,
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
  primaryIssue,
  selectedIssues,
  skeleton,
  selectionSrcs,
}: WorkspaceProps) {
  return (
    <div class="preview-workspace surface-light">
      <div class="selection-header">
        <div class="selection-identity">
          <div class="selection-title-row">
            <h1 class="selection-title">{selected?.name ?? 'No selection'}</h1>
            {selected && <span class="badge badge-accent">Component</span>}
          </div>
          <span class="selection-path">
            {selected
              ? `${selected.file}${selectedLine ? `:${selectedLine}` : ''}  ·  ${usageLabel}`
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
              agentConnected
                ? 'Click an element in the app to find its source'
                : 'The runtime agent is not connected to the app yet'
            }
          >
            <span class="chip-dot" aria-hidden="true" />
            Inspect
          </button>
          <span class="viewport-selector">
            {Icons.monitor}
            <span>Desktop</span>
          </span>
          <span class="zoom-display">100%</span>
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

      {primaryIssue && (
        <div class="issue-banner" role="status">
          <span class="issue-title">
            {selectedIssues > 1 ? `01 ` : ''}
            {diagnosticTitle(primaryIssue)}
          </span>
          <span class="issue-detail">
            {primaryIssue.message} ·{' '}
            {formatLocation({
              file: primaryIssue.file,
              line: primaryIssue.range.start.line,
            })}
            {selectedIssues > 1 ? ` · +${selectedIssues - 1} more` : ''}
          </span>
        </div>
      )}

      {showSkeleton && (
        <div class="skeleton-panel">
          <div class="skeleton-explanation">
            <span class="skeleton-title">Skeleton</span>
            <div class="skeleton-desc">
              <div>Structure without styling.</div>
              <div>
                {selected?.name ?? 'Component'} · {skeleton.length} tagged{' '}
                {skeleton.length === 1 ? 'element' : 'elements'}
              </div>
            </div>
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
                  class={row.src === selectionSrcs[0] ? 'skeleton-row is-focus' : 'skeleton-row'}
                >
                  {`<${row.tag}> · line ${row.line}`}
                </div>
              ))
            )}
            {skeleton.length > 5 && <div class="skeleton-row">+{skeleton.length - 5} more</div>}
          </div>
        </div>
      )}
    </div>
  );
}
