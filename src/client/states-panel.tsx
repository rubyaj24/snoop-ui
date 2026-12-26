import { useCallback, useEffect, useState } from 'preact/hooks';
import { sendRelay } from './api.js';
import type {
  MeasuredElement as ProtocolElement,
  DashboardMessage,
  PseudoState,
} from '@snoopui/core/runtime/protocol.js';

// The measured payload does not carry these fields today. They are read when a
// future agent adds them, and treated as absent otherwise.
type MeasuredElement = ProtocolElement & {
  dataset?: { snoopPseudo?: string };
  classes?: readonly string[];
};

const PSEUDO_STATES: readonly PseudoState[] = [
  'hover',
  'focus',
  'active',
  'focus-visible',
  'focus-within',
];

const PSEUDO_LABELS: Record<PseudoState, string> = {
  hover: ':hover',
  focus: ':focus',
  active: ':active',
  'focus-visible': ':focus-visible',
  'focus-within': ':focus-within',
};

const VIEWPORT_PRESETS = [
  { label: 'Mobile', width: 375 },
  { label: 'Tablet', width: 768 },
  { label: 'Desktop', width: 1024 },
  { label: 'Wide', width: 1440 },
  { label: 'Custom', width: 0 },
] as const;

interface StatesPanelProps {
  selectedSources: readonly string[];
  elements: readonly MeasuredElement[];
  socket: WebSocket | null;
  onViewportChange: (width: number) => void;
  currentViewport: number;
}

export function StatesPanel({
  selectedSources,
  elements,
  socket,
  onViewportChange,
  currentViewport,
}: StatesPanelProps) {
  const [pseudoStates, setPseudoStates] = useState<Record<string, Set<PseudoState>>>({});
  const [customWidth, setCustomWidth] = useState<string>('');
  const [variants, setVariants] = useState<Record<string, string[]>>({});

  // Initialize pseudo-states from elements
  useEffect(() => {
    const initial: Record<string, Set<PseudoState>> = {};
    for (const src of selectedSources) {
      const element = elements.find((el) => el.src === src);
      if (element?.dataset?.snoopPseudo) {
        initial[src] = new Set(
          element.dataset.snoopPseudo.split(' ').filter(Boolean) as PseudoState[],
        );
      }
    }
    setPseudoStates(initial);
  }, [selectedSources, elements]);

  // Detect variants based on class names (common patterns)
  useEffect(() => {
    const detected: Record<string, string[]> = {};
    for (const src of selectedSources) {
      const element = elements.find((el) => el.src === src);
      if (element) {
        const variantClasses = (element.classes ?? []).filter((cls: string) =>
          /^(variant|state|mode|theme|size|color)-/i.test(cls),
        );
        if (variantClasses.length > 0) {
          detected[src] = variantClasses;
        }
      }
    }
    setVariants(detected);
  }, [selectedSources, elements]);

  const togglePseudo = useCallback(
    (src: string, pseudo: PseudoState, enabled: boolean) => {
      setPseudoStates((current) => {
        const next = new Map(Object.entries(current).map(([k, v]) => [k, new Set(v)]));
        const set = next.get(src) ?? new Set<PseudoState>();
        if (enabled) {
          set.add(pseudo);
        } else {
          set.delete(pseudo);
        }
        next.set(src, set);
        return Object.fromEntries(next);
      });

      if (socket?.readyState === WebSocket.OPEN) {
        sendRelay(socket, {
          kind: 'pseudo',
          src,
          pseudo,
          enabled,
        } as DashboardMessage);
      }
    },
    [socket],
  );

  const handleViewportPreset = useCallback(
    (width: number) => {
      if (width === 0) {
        // Custom - will use the input value
        return;
      }
      setCustomWidth('');
      onViewportChange(width);
    },
    [onViewportChange],
  );

  const handleCustomWidth = useCallback(
    (e: Event) => {
      const value = (e.target as HTMLInputElement).value;
      setCustomWidth(value);
      const width = parseInt(value, 10);
      if (!isNaN(width) && width > 0) {
        onViewportChange(width);
      }
    },
    [onViewportChange],
  );

  if (selectedSources.length === 0) {
    return (
      <section class="states-panel">
        <p class="muted-note">Select a component to inspect its states and variants.</p>
      </section>
    );
  }

  const firstSrc = selectedSources[0] as string;
  const firstElement = elements.find((el) => el.src === firstSrc);
  const activePseudos = pseudoStates[firstSrc] ?? new Set<PseudoState>();

  return (
    <section class="states-panel">
      <div class="states-section">
        <h3>Pseudo-states</h3>
        <p class="states-description">
          Force CSS pseudo-states on the selected element to inspect hover, focus, and active
          styles.
        </p>
        <div class="pseudo-grid">
          {PSEUDO_STATES.map((pseudo) => (
            <label key={pseudo} class="pseudo-toggle">
              <input
                type="checkbox"
                checked={activePseudos.has(pseudo)}
                onChange={(e) =>
                  togglePseudo(firstSrc, pseudo, (e.currentTarget as HTMLInputElement).checked)
                }
              />
              <span class="pseudo-label">{PSEUDO_LABELS[pseudo]}</span>
            </label>
          ))}
        </div>
      </div>

      {(variants[firstSrc]?.length ?? 0) > 0 && (
        <div class="states-section">
          <h3>Detected Variants</h3>
          <p class="states-description">
            Classes that look like variant modifiers (e.g., <code>variant-primary</code>,{' '}
            <code>size-lg</code>, <code>theme-dark</code>).
          </p>
          <ul class="variant-list">
            {(variants[firstSrc] ?? []).map((variant: string) => (
              <li key={variant} class="variant-item">
                <code>{variant}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div class="states-section">
        <h3>Responsive Preview</h3>
        <p class="states-description">Resize the preview iframe to test responsive breakpoints.</p>
        <div class="viewport-controls">
          {VIEWPORT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              class={`viewport-btn ${currentViewport === preset.width ? 'is-active' : ''}`}
              onClick={() => handleViewportPreset(preset.width)}
              disabled={preset.width === 0 && !customWidth}
            >
              {preset.label}
              {preset.width > 0 && <span class="viewport-width">{preset.width}px</span>}
            </button>
          ))}
          {currentViewport > 0 && !VIEWPORT_PRESETS.some((p) => p.width === currentViewport) && (
            <button
              type="button"
              class="viewport-btn is-active"
              onClick={() => handleViewportPreset(currentViewport)}
            >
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
            placeholder="Enter width in px"
            onChange={handleCustomWidth}
          />
          <span class="unit">px</span>
        </div>
      </div>

      <div class="states-section">
        <h3>Element Classes</h3>
        <p class="states-description">All class names currently applied to the selected element.</p>
        {firstElement?.classes?.length ? (
          <ul class="class-list">
            {firstElement.classes.map((cls: string) => (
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
