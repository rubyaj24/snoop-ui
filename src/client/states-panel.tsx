import { useCallback, useEffect, useState } from 'preact/hooks';
import { sendRelay } from './api.js';
import type {
  DashboardMessage,
  ElementDetail,
  PseudoState,
} from '@snoopui/core/runtime/protocol.js';
import {
  keepOnly,
  PSEUDO_STATES,
  variantClasses,
  withPseudo,
  type ForcedStates,
} from './states-model.js';

const PSEUDO_LABELS: Record<PseudoState, string> = {
  hover: ':hover',
  focus: ':focus',
  active: ':active',
  'focus-visible': ':focus-visible',
  'focus-within': ':focus-within',
};

/** Width 0 fills the available space. */
const VIEWPORT_PRESETS = [
  { label: 'Fit', width: 0 },
  { label: 'Mobile', width: 375 },
  { label: 'Tablet', width: 768 },
  { label: 'Desktop', width: 1024 },
  { label: 'Wide', width: 1440 },
] as const;

interface StatesPanelProps {
  selectedSources: readonly string[];
  /** Detail of the selected element; supplies its class names. */
  detail: ElementDetail | null;
  socket: WebSocket | null;
  onViewportChange: (width: number) => void;
  currentViewport: number;
}

export function StatesPanel({
  selectedSources,
  detail,
  socket,
  onViewportChange,
  currentViewport,
}: StatesPanelProps) {
  const [forced, setForced] = useState<ForcedStates>({});
  const [customWidth, setCustomWidth] = useState<string>('');
  const firstSrc = selectedSources[0];

  // The agent drops forced states when the selection moves to another element.
  useEffect(() => {
    setForced((current) => keepOnly(current, firstSrc));
  }, [firstSrc]);

  const togglePseudo = useCallback(
    (src: string, pseudo: PseudoState, enabled: boolean) => {
      setForced((current) => withPseudo(current, src, pseudo, enabled));

      if (socket?.readyState === WebSocket.OPEN) {
        sendRelay(socket, { kind: 'pseudo', src, pseudo, enabled } as DashboardMessage);
      }
    },
    [socket],
  );

  const handleCustomWidth = useCallback(
    (e: Event) => {
      const value = (e.target as HTMLInputElement).value;
      setCustomWidth(value);
      const width = parseInt(value, 10);
      if (!isNaN(width) && width >= 200 && width <= 3840) {
        onViewportChange(width);
      }
    },
    [onViewportChange],
  );

  if (!firstSrc) {
    return (
      <section class="states-panel">
        <p class="muted-note">Select a component to inspect its states and variants.</p>
      </section>
    );
  }

  const active = forced[firstSrc] ?? [];
  // The detail can lag behind a new selection; its classes belong to `detail.src`.
  const classes = detail && detail.src === firstSrc ? detail.classes : [];
  const variants = variantClasses(classes);
  const isPreset = VIEWPORT_PRESETS.some((preset) => preset.width === currentViewport);

  return (
    <section class="states-panel">
      <div class="states-section">
        <h3>Pseudo-states</h3>
        <p class="states-description">
          Force CSS pseudo-states on the selected element to inspect hover, focus, and active
          styles. Cleared when you select another element.
        </p>
        <div class="pseudo-grid">
          {PSEUDO_STATES.map((pseudo) => (
            <label key={pseudo} class="pseudo-toggle">
              <input
                type="checkbox"
                checked={active.includes(pseudo)}
                onChange={(e) =>
                  togglePseudo(firstSrc, pseudo, (e.currentTarget as HTMLInputElement).checked)
                }
              />
              <span class="pseudo-label">{PSEUDO_LABELS[pseudo]}</span>
            </label>
          ))}
        </div>
      </div>

      {variants.length > 0 && (
        <div class="states-section">
          <h3>Detected Variants</h3>
          <p class="states-description">
            Read-only. Classes on the selected element that look like variant modifiers (for example{' '}
            <code>variant-primary</code>, <code>size-lg</code>, <code>theme-dark</code>).
          </p>
          <ul class="variant-list">
            {variants.map((variant) => (
              <li key={variant} class="variant-item">
                <code>{variant}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div class="states-section">
        <h3>Responsive Preview</h3>
        <p class="states-description">Resize the preview to test responsive breakpoints.</p>
        <div class="viewport-controls">
          {VIEWPORT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              class={`viewport-btn ${currentViewport === preset.width ? 'is-active' : ''}`}
              onClick={() => {
                setCustomWidth('');
                onViewportChange(preset.width);
              }}
            >
              {preset.label}
              {preset.width > 0 && <span class="viewport-width">{preset.width}px</span>}
            </button>
          ))}
          {!isPreset && (
            <button type="button" class="viewport-btn is-active" disabled>
              Custom <span class="viewport-width">{currentViewport}px</span>
            </button>
          )}
        </div>
        <div class="custom-width-input">
          <label htmlFor="custom-width">Custom width:</label>
          <input
            id="custom-width"
            type="number"
            min="200"
            max="3840"
            value={customWidth}
            placeholder="200 to 3840"
            onInput={handleCustomWidth}
          />
          <span class="unit">px</span>
        </div>
      </div>

      <div class="states-section">
        <h3>Element Classes</h3>
        <p class="states-description">All class names currently applied to the selected element.</p>
        {classes.length > 0 ? (
          <ul class="class-list">
            {classes.map((cls) => (
              <li key={cls} class="class-item">
                <code>{cls}</code>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted-note">No classes on this element.</p>
        )}
      </div>
    </section>
  );
}
