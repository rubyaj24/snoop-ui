import { useEffect, useRef, useState } from 'preact/hooks';
import { isCanvasPropsMessage, parseCanvasEvent } from '@snoopui/core/runtime/canvas-protocol.js';
import { propsMessage } from './prop-controls-model.js';
import type { CompareTile } from './states-detect.js';

export interface CompareGridProps {
  /** Canvas URL of the selected component, the same one Preview one uses. */
  src: string;
  componentId: string;
  tiles: readonly CompareTile[];
}

/**
 * One canvas frame per tile. Each frame loads the normal canvas URL and gets
 * its state's prop overrides through the existing `props` message, answered
 * to that frame's own `props-ready`. Nothing is written anywhere.
 */
export function CompareGrid({ src, componentId, tiles }: CompareGridProps) {
  const [picked, setPicked] = useState(tiles[0]?.id ?? 'default');
  const selected = tiles.some((tile) => tile.id === picked) ? picked : (tiles[0]?.id ?? '');
  return (
    <section class="compare-grid" aria-label="Compare states">
      <header class="compare-head">
        <h3>Compare states</h3>
        <span class="chip-count">{tiles.length - 1} selected</span>
      </header>
      <p class="muted-note">
        Pick a tile to inspect it. Each tile is the same component with one state's props.
      </p>
      <div class="compare-tiles">
        {tiles.map((tile) => (
          <CompareTileView
            key={tile.id}
            src={src}
            componentId={componentId}
            tile={tile}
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
  selected,
  onPick,
}: {
  src: string;
  componentId: string;
  tile: CompareTile;
  selected: boolean;
  onPick(): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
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
      if (message?.type === 'props-ready' && message.component === componentId) post();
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
      <div class="compare-tile-head">
        <strong>{tile.label}</strong>
        <span class="compare-source">{tile.sourceLabel}</span>
      </div>
      <iframe
        ref={frame}
        class="compare-frame"
        title={`${tile.label} state preview`}
        src={src}
        loading="lazy"
      />
      <button type="button" class="compare-pick" onClick={onPick} aria-pressed={selected}>
        {selected ? 'Selected' : `Select ${tile.label}`}
      </button>
    </div>
  );
}
