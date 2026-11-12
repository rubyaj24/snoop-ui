import type { Rect } from './protocol.js';

export interface OverlayItem {
  rect: Rect;
  label: string;
}

export interface Overlay {
  showHover(item: OverlayItem | undefined): void;
  showSelected(items: OverlayItem[]): void;
  /**
   * Isolated view: cover everything except the selection with an opaque
   * backdrop and drop the selection outlines. The page itself is not changed,
   * so measurement and inspection keep working.
   */
  setIsolated(isolated: boolean): void;
  clearHover(): void;
  clearSelected(): void;
  destroy(): void;
}

const HOVER_COLOR = '#6366f1';
const SELECTED_COLOR = '#16a34a';
const FOCUS_DIM = 'rgba(17, 17, 41, 0.55)';
const ISOLATE_BACKDROP = '#f4f2fb';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DIM_MASK_ID = 'snoop-dim-mask';

interface Dim {
  svg: SVGSVGElement;
  update(rects: Rect[], fill: string): void;
}

/**
 * A layer over the whole viewport with the selected rectangles cut out. A mask
 * is used instead of per-box shadows because overlapping or nested selections
 * must stay clear.
 */
function createDim(doc: Document): Dim {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    'width:100vw',
    'height:100vh',
    'display:none',
    'pointer-events:none',
  ].join(';');

  const defs = doc.createElementNS(SVG_NS, 'defs');
  const mask = doc.createElementNS(SVG_NS, 'mask');
  mask.setAttribute('id', DIM_MASK_ID);
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '0');
  mask.setAttribute('y', '0');
  mask.setAttribute('width', '100%');
  mask.setAttribute('height', '100%');

  const visible = doc.createElementNS(SVG_NS, 'rect');
  visible.setAttribute('width', '100%');
  visible.setAttribute('height', '100%');
  visible.setAttribute('fill', '#fff');

  const holes = doc.createElementNS(SVG_NS, 'g');
  holes.setAttribute('fill', '#000');

  mask.append(visible, holes);
  defs.append(mask);

  const layer = doc.createElementNS(SVG_NS, 'rect');
  layer.setAttribute('width', '100%');
  layer.setAttribute('height', '100%');
  layer.setAttribute('mask', `url(#${DIM_MASK_ID})`);

  svg.append(defs, layer);

  return {
    svg,
    update(rects, fill) {
      holes.replaceChildren();

      for (const rect of rects) {
        const hole = doc.createElementNS(SVG_NS, 'rect');
        hole.setAttribute('x', String(rect.left));
        hole.setAttribute('y', String(rect.top));
        hole.setAttribute('width', String(rect.width));
        hole.setAttribute('height', String(rect.height));
        holes.append(hole);
      }

      layer.setAttribute('fill', fill);
      svg.style.display = rects.length > 0 ? 'block' : 'none';
    },
  };
}

/**
 * Draw the inspection overlay inside the host app document.
 *
 * The overlay never receives pointer events, so the app stays usable while it
 * is shown. Clicks are intercepted separately by the agent when inspect mode
 * is on.
 */
export function createOverlay(doc: Document): Overlay {
  const root = doc.createElement('div');
  root.setAttribute('data-snoop-overlay', '');
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    'width:0',
    'height:0',
    'z-index:2147483647',
    'pointer-events:none',
    'contain:layout style size',
  ].join(';');

  const dim = createDim(doc);
  const hover = createMarker(doc, HOVER_COLOR);
  const selected: Marker[] = [];
  let items: OverlayItem[] = [];
  let isolated = false;

  // The dim layer goes first so the markers draw on top of it.
  root.append(dim.svg, hover.box, hover.label);
  doc.body?.append(root);

  function place(marker: Marker, rect: Rect, label: string): void {
    marker.box.style.top = `${rect.top}px`;
    marker.box.style.left = `${rect.left}px`;
    marker.box.style.width = `${rect.width}px`;
    marker.box.style.height = `${rect.height}px`;
    marker.box.style.display = 'block';

    marker.label.textContent = label;
    marker.label.style.display = 'block';

    const labelTop = rect.top - 20 < 0 ? rect.top + 2 : rect.top - 20;
    marker.label.style.top = `${labelTop}px`;
    marker.label.style.left = `${rect.left}px`;
  }

  function hide(marker: Marker): void {
    marker.box.style.display = 'none';
    marker.label.style.display = 'none';
  }

  function removeMarkers(): void {
    for (const marker of selected) {
      hide(marker);
      marker.box.remove();
      marker.label.remove();
    }

    selected.length = 0;
  }

  function render(): void {
    removeMarkers();

    // Outlines are noise in the isolated view; the backdrop frames the selection.
    if (!isolated) {
      for (const item of items) {
        const marker = createMarker(doc, SELECTED_COLOR);
        root.append(marker.box, marker.label);
        selected.push(marker);
        place(marker, item.rect, item.label);
      }
    }

    dim.update(
      items.map((item) => item.rect),
      isolated ? ISOLATE_BACKDROP : FOCUS_DIM,
    );
  }

  function clearSelected(): void {
    items = [];
    render();
  }

  return {
    showHover(item) {
      if (!item) {
        hide(hover);
        return;
      }

      place(hover, item.rect, item.label);
    },

    showSelected(next) {
      items = next;
      render();
    },

    setIsolated(next) {
      isolated = next;
      render();
    },

    clearHover() {
      hide(hover);
    },

    clearSelected,

    destroy() {
      removeMarkers();
      hover.box.remove();
      hover.label.remove();
      dim.svg.remove();
      root.remove();
    },
  };
}

interface Marker {
  box: HTMLElement;
  label: HTMLElement;
}

function createMarker(doc: Document, color: string): Marker {
  const box = doc.createElement('div');
  box.style.cssText = [
    'position:fixed',
    'display:none',
    'box-sizing:border-box',
    'pointer-events:none',
    `border:2px solid ${color}`,
    `background:${color}1f`,
    'border-radius:2px',
  ].join(';');

  const label = doc.createElement('div');
  label.style.cssText = [
    'position:fixed',
    'display:none',
    'pointer-events:none',
    'white-space:nowrap',
    'font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    `background:${color}`,
    'color:#ffffff',
    'padding:2px 5px',
    'border-radius:4px',
    'max-width:60vw',
    'overflow:hidden',
    'text-overflow:ellipsis',
  ].join(';');

  return { box, label };
}
