import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { ComponentIsolation } from './providers-model.js';
import type { CanvasPropsApi } from './use-canvas-props.js';
import {
  effectiveValue,
  formatCall,
  formatJson,
  functionMarker,
  isFunctionMarker,
  overrideSummary,
  parseControlInput,
  planControls,
  variantGroups,
  type ControlSpec,
  type EffectiveValue,
  type ValueSource,
} from './prop-controls-model.js';

export interface PropControlsProps {
  selected: ComponentNode;
  isolation: ComponentIsolation | undefined;
  /** Placeholder props the canvas URL carries (the lowest layer). */
  placeholders: Readonly<Record<string, unknown>> | undefined;
  /** Args of the story the canvas renders, the layer between fixtures and overrides. */
  storyArgs?: Readonly<Record<string, unknown>>;
  /** Class names on the selected rendered element, for inferred variants. */
  classes: readonly string[];
  api: CanvasPropsApi;
  /** Overrides only reach the isolated canvas. */
  canvasActive: boolean;
}

const SOURCE_LABEL: Record<ValueSource, string | null> = {
  override: 'Override',
  story: 'Story',
  fixture: 'Fixture',
  placeholder: 'Placeholder',
  default: 'Default',
  none: null,
};

/** Props and data controls with a variant switcher. Preview only: source is never written. */
export function PropControls({
  selected,
  isolation,
  placeholders,
  storyArgs,
  classes,
  api,
  canvasActive,
}: PropControlsProps) {
  const [resetToken, setResetToken] = useState(0);
  const specs = planControls(selected.props);
  const fixtures = isolation?.fixtures;
  const current: Record<string, unknown> = {};
  for (const spec of specs) {
    const value = effectiveValue(spec, api.overrides, fixtures, placeholders, storyArgs).value;
    if (value !== undefined) current[spec.name] = value;
  }
  const groups = variantGroups(selected.props, classes, current);

  return (
    <div class="prop-controls" data-testid="prop-controls">
      <div class="prop-controls-head">
        <span class="section-title">Controls</span>
        <button
          type="button"
          class="link-button"
          data-testid="prop-reset-all"
          disabled={api.count === 0}
          onClick={() => {
            api.resetAll();
            setResetToken((token) => token + 1);
          }}
        >
          Reset overrides
        </button>
      </div>
      <div class="muted-note" data-testid="prop-override-count">
        {overrideSummary(api.count)}
      </div>
      {!canvasActive && (
        <div class="muted-note">Overrides apply to the Canvas. Switch to Canvas to see them.</div>
      )}

      {specs.length === 0 && <div class="muted-note">{selected.name} takes no declared props.</div>}

      {groups.length > 0 && (
        <div class="prop-card" data-testid="variants-card">
          <div class="prop-card-head">
            <strong>Variants</strong>
            <span class="badge">
              {groups.every((group) => group.confidence === 'EXTRACTED')
                ? 'Extracted'
                : groups.every((group) => group.confidence === 'INFERRED')
                  ? 'Inferred'
                  : 'Extracted · Inferred'}
            </span>
          </div>
          {groups.map((group) => (
            <div
              class="variant-row"
              key={group.prop}
              role="group"
              aria-label={`${group.prop} variants`}
            >
              <span class="prop-type">
                {group.prop} · {group.confidence === 'EXTRACTED' ? 'Extracted' : 'Inferred'}
              </span>
              <div class="variant-chips">
                {group.options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    class={option.active ? 'variant-chip is-active' : 'variant-chip'}
                    aria-pressed={option.active}
                    data-testid={`variant-${group.prop}-${option.value}`}
                    title={option.isDefault ? 'Default' : undefined}
                    onClick={() => api.setOverride(group.prop, option.value)}
                  >
                    {option.value}
                    {option.isDefault ? ' (default)' : ''}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <span class="prop-type">Click a variant to preview it. Source is unchanged.</span>
        </div>
      )}

      {specs.map((spec) => (
        <PropControl
          key={spec.name}
          spec={spec}
          effective={effectiveValue(spec, api.overrides, fixtures, placeholders, storyArgs)}
          api={api}
          resetToken={resetToken}
        />
      ))}

      {api.calls.length > 0 && (
        <div class="prop-card" data-testid="prop-call-log">
          <div class="prop-card-head">
            <strong>Calls</strong>
            <button type="button" class="link-button" onClick={api.clearCalls}>
              Clear
            </button>
          </div>
          <ol class="prop-calls">
            {api.calls.map((call, index) => (
              <li key={index}>
                <code>{formatCall(call)}</code>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

interface PropControlProps {
  spec: ControlSpec;
  effective: EffectiveValue;
  api: CanvasPropsApi;
  resetToken: number;
}

function PropControl({ spec, effective, api, resetToken }: PropControlProps) {
  const overridden = effective.source === 'override';
  const label = SOURCE_LABEL[effective.source];
  return (
    <div class="prop-card" data-testid={`prop-${spec.name}`}>
      <div class="prop-card-head">
        <strong>{spec.name}</strong>
        <span class="prop-type">{spec.required ? 'Required' : 'Optional'}</span>
      </div>
      <div class="prop-meta">
        <code class="prop-type" title={spec.type}>
          {spec.type ?? 'unknown type'}
        </code>
        {label && (
          <span
            class={overridden ? 'badge badge-accent' : 'badge'}
            data-testid={`prop-source-${spec.name}`}
          >
            {label}
          </span>
        )}
      </div>
      <ControlInput spec={spec} effective={effective} api={api} resetToken={resetToken} />
      {api.rejected[spec.name] && (
        <span class="prop-error" role="alert" data-testid={`prop-rejected-${spec.name}`}>
          {api.rejected[spec.name]}
        </span>
      )}
      {spec.defaultValue !== undefined && (
        <span class="prop-type">Default · {spec.defaultValue}</span>
      )}
      {effective.fixtureRef && (
        <span class="prop-type">Fixture {effective.fixtureRef}, resolved in the canvas</span>
      )}
      {overridden && spec.kind !== 'readonly' && (
        <button
          type="button"
          class="link-button prop-reset"
          data-testid={`prop-reset-${spec.name}`}
          onClick={() => api.resetOverride(spec.name)}
        >
          Reset
        </button>
      )}
    </div>
  );
}

function ControlInput({ spec, effective, api, resetToken }: PropControlProps) {
  const id = `prop-control-${spec.name}`;
  const testId = id;
  switch (spec.kind) {
    case 'readonly':
      return (
        <span class="prop-type" data-testid={testId}>
          Read-only: {spec.reason}
        </span>
      );
    case 'boolean':
      return (
        <label class="prop-switch">
          <input
            id={id}
            type="checkbox"
            role="switch"
            data-testid={testId}
            checked={effective.value === true}
            onChange={(event) => api.setOverride(spec.name, event.currentTarget.checked)}
          />
          <span>{effective.value === true ? 'On' : 'Off'}</span>
        </label>
      );
    case 'select':
      return (
        <select
          id={id}
          class="prop-input"
          aria-label={spec.name}
          data-testid={testId}
          value={effective.value === undefined ? '' : String(effective.value)}
          onChange={(event) => {
            const text = event.currentTarget.value;
            if (text === '') {
              api.resetOverride(spec.name);
              return;
            }
            const parsed = parseControlInput(spec, text);
            if (parsed.ok) api.setOverride(spec.name, parsed.value);
          }}
        >
          <option value="">
            {spec.defaultValue ? `Default (${spec.defaultValue})` : 'Not set'}
          </option>
          {(spec.options ?? []).map((option) => (
            <option key={String(option)} value={String(option)}>
              {String(option)}
            </option>
          ))}
        </select>
      );
    case 'function': {
      const logging = isFunctionMarker(effective.value);
      return (
        <div class="prop-function">
          <code class="prop-type">{logging ? 'Logged: calls appear below' : 'Not passed'}</code>
          <button
            type="button"
            class={logging ? 'chip' : 'chip is-off'}
            id={id}
            data-testid={testId}
            aria-pressed={logging}
            onClick={() =>
              logging ? api.resetOverride(spec.name) : api.setOverride(spec.name, functionMarker())
            }
          >
            {logging ? 'Logged' : 'Log calls'}
          </button>
        </div>
      );
    }
    default:
      return (
        <TextControl spec={spec} effective={effective} api={api} resetToken={resetToken} id={id} />
      );
  }
}

function initialText(spec: ControlSpec, effective: EffectiveValue): string {
  if (spec.kind === 'json') return formatJson(effective.value);
  return effective.value === undefined ? '' : String(effective.value);
}

/** string, number, ReactNode and JSON controls. A draft keeps invalid text on screen with its error. */
function TextControl({ spec, effective, api, resetToken, id }: PropControlProps & { id: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A reset, of this prop or of all of them, drops the draft. Becoming an
  // override while typing must not, or the text would be reformatted mid-edit.
  const overridden = effective.source === 'override';
  const wasOverridden = useRef(overridden);
  useEffect(() => {
    const reset = wasOverridden.current && !overridden;
    wasOverridden.current = overridden;
    if (reset) {
      setDraft(null);
      setError(null);
    }
  }, [overridden]);
  useEffect(() => {
    setDraft(null);
    setError(null);
  }, [resetToken]);

  const text = draft ?? initialText(spec, effective);
  const onInput = (value: string) => {
    setDraft(value);
    const parsed = parseControlInput(spec, value);
    if (parsed.ok) {
      setError(null);
      api.setOverride(spec.name, parsed.value);
    } else {
      setError(parsed.error);
    }
  };
  const common = {
    id,
    class: 'prop-input',
    'aria-label': spec.name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
    'data-testid': id,
    value: text,
  };
  return (
    <>
      {spec.kind === 'json' ? (
        <textarea
          {...common}
          rows={Math.min(8, Math.max(3, text.split('\n').length))}
          spellcheck={false}
          placeholder={
            effective.fixtureRef ? 'Provided by the fixture. Type JSON to override.' : ''
          }
          onInput={(event) => onInput(event.currentTarget.value)}
        />
      ) : (
        <input
          {...common}
          type="text"
          inputMode={spec.kind === 'number' ? 'decimal' : 'text'}
          onInput={(event) => onInput(event.currentTarget.value)}
        />
      )}
      {error && (
        <span class="prop-error" id={`${id}-error`} role="alert" data-testid={`${id}-error`}>
          {error} The canvas keeps the last valid value.
        </span>
      )}
    </>
  );
}
