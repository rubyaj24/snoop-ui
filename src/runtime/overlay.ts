import type { Rect } from './protocol.js';

export interface OverlayItem {
  rect: Rect;
  label: string;
}

export interface Overlay {
  showHover(item: OverlayItem | undefined): void;
  showSelected(items: OverlayItem[]): void;
  clearHover(): void;
  clearSelected(): void;
  destroy(): void;
}

const HOVER_COLOR = '#6366f1';
const SELECTED_COLOR = '#16a34a';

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

  const hover = createMarker(doc, HOVER_COLOR);
  const selected: Marker[] = [];

  root.append(hover.box, hover.label);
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

  function clearSelected(): void {
    for (const marker of selected) {
      hide(marker);
      marker.box.remove();
      marker.label.remove();
    }

    selected.length = 0;
  }

  return {
    showHover(item) {
      if (!item) {
        hide(hover);
        return;
      }

      place(hover, item.rect, item.label);
    },

    showSelected(items) {
      clearSelected();

      for (const item of items) {
        const marker = createMarker(doc, SELECTED_COLOR);
        root.append(marker.box, marker.label);
        selected.push(marker);
        place(marker, item.rect, item.label);
      }
    },

    clearHover() {
      hide(hover);
    },

    clearSelected,

    destroy() {
      clearSelected();
      hover.box.remove();
      hover.label.remove();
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
