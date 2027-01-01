import { useEffect, useRef, useState } from 'preact/hooks';
import { isCanvasPropsMessage, parseCanvasEvent } from '@snoopui/core/runtime/canvas-protocol.js';
import { propsMessage } from './prop-controls-model.js';
import { missingForTile, selectedTileId, tileFrameHeight } from './compare-model.js';
import type { CompareTile } from './states-detect.js';

export interface CompareGridProps {
  /** Canvas URL of the selected component, the same one Preview one uses. */
  src: string;
  componentId: string;
  tiles: readonly CompareTile[];
  /** Required props no placeholder could fill; a tile shows them only when its state lacks them. */
  unfilled?: readonly string[];
  /** Wrapper badge of the isolation status, shown in the header so it never overlaps the count. */
  badge?: string | undefined;
}

/**
 * One canvas frame per tile. Each frame loads the normal canvas URL and gets
 * its state's prop overrides through the existing `props` message, answered
 * to that frame's own `props-ready`. Nothing is written anywhere.
 */
export function CompareGrid({ src, componentId, tiles, unfilled = [], badge }: CompareGridProps) {
  const [picked, setPicked] = useState(tiles[0]?.id ?? '');
  const selected = selectedTileId(tiles, picked);
  return (
    <section class="compare-grid" aria-label="Compare states">
      <header class="compare-head">
        <h3>Compare states</h3>
        <span class="compare-head-meta">
          {badge && <span class="stage-badge is-inline">{badge}</span>}
          <span class="chip-count">{tiles.length} selected</span>
        </span>
      </header>
      <p class="muted-note">
        Pick a tile to inspect it. Each tile is the same component with one state's props.
      </p>
      {tiles.length === 0 && (
        <p class="muted-note">Check at least one state in the States tab to compare.</p>
      )}
      <div class="compare-tiles">
        {tiles.map((tile) => (
          <CompareTileView
            key={tile.id}
            src={src}
            componentId={componentId}
            tile={tile}
            missing={missingForTile(unfilled, tile)}
            selected={tile.id === selected}
            onPick={() => setPicked(tile.id)}
          />
        ))}
      </div>
    </section>
  );
}

function CompareTileView({
  src,
  componentId,
  tile,
  missing,
  selected,
  onPick,
}: {
  src: string;
  componentId: string;
  tile: CompareTile;
  missing: readonly string[];
  selected: boolean;
  onPick(): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const latest = useRef(tile.props);
  latest.current = tile.props;

  const post = () => {
    const target = frame.current;
    if (!target?.contentWindow) return;
    try {
      const origin = new URL(target.src, window.location.href).origin;
      const message = propsMessage(componentId, latest.current);
      if (isCanvasPropsMessage(message)) target.contentWindow.postMessage(message, origin);
    } catch {
      // The frame is navigating; it asks again once it loads.
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const message = parseCanvasEvent(event.data);
      if (message?.component !== componentId) return;
      if (message.type === 'props-ready') post();
      else if (message.type === 'size') setHeight(message.height);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [componentId]);

  useEffect(post, [tile.props]);

  return (
    <div
      class={selected ? 'compare-tile is-selected' : 'compare-tile'}
      data-testid="compare-tile"
      data-state={tile.id}
    >
      <button
        type="button"
        class="compare-tile-head"
        onClick={onPick}
        aria-pressed={selected}
        title={`Inspect the ${tile.label} state`}
      >
        <strong>{tile.label}</strong>
        <span class="compare-source">{tile.sourceLabel}</span>
        {selected && <span class="compare-selected">Selected</span>}
      </button>
      {missing.length > 0 && (
        <p class="compare-missing" role="note">
          Missing required props: {missing.join(', ')}.
        </p>
      )}
      <iframe
        ref={frame}
        class="compare-frame"
        style={{ height: `${tileFrameHeight(height)}px` }}
        title={`${tile.label} state preview`}
        src={src}
        loading="lazy"
        scrolling="no"
      />
    </div>
  );
}
