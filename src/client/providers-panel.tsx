import { useState } from 'preact/hooks';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import {
  providerCards,
  routerNeeded,
  uncoveredNeeds,
  type CanvasIsolationResult,
  type ComponentIsolation,
} from './providers-model.js';

export interface ProvidersPanelProps {
  selected: ComponentNode | null;
  isolation: ComponentIsolation | undefined;
  result: CanvasIsolationResult | null;
  /** Whether the isolation report could be loaded at all. */
  loaded: boolean;
  onUseAppView(): void;
}

/** The Inspector's "Providers and context" section. */
export function ProvidersPanel({
  selected,
  isolation,
  result,
  loaded,
  onUseAppView,
}: ProvidersPanelProps) {
  const [showConfig, setShowConfig] = useState(false);
  if (!selected) {
    return <div class="muted-note">Select a component to see its providers.</div>;
  }
  if (!isolation) {
    return (
      <div class="muted-note">
        {loaded ? 'No isolation details for this component.' : 'Loading isolation details…'}
      </div>
    );
  }
  const cards = providerCards(isolation, result);
  const uncovered = uncoveredNeeds(isolation);
  const fixtures = Object.keys(isolation.fixtures);
  return (
    <div class="style-declarations providers-panel">
      <span class="section-title">Providers and context</span>
      {isolation.status === 'limited' && isolation.limitation && (
        <div class="provider-card limitation-card" role="note">
          <span class="provider-eyebrow">
            {isolation.limitation.confidence === 'EXTRACTED' ? 'Extracted' : 'Inferred'}
          </span>
          <strong>{selected.name} cannot be isolated</strong>
          <span class="provider-evidence">{isolation.limitation.reason}</span>
          <span class="provider-evidence">{isolation.limitation.evidence}</span>
          <button type="button" class="chip" onClick={onUseAppView}>
            Use App view
          </button>
        </div>
      )}
      {isolation.unknownProviders && isolation.unknownProviders.length > 0 && (
        <div class="provider-card" role="note">
          <div class="provider-head">
            <strong>Unknown provider</strong>
            <span class="badge badge-error">Config</span>
          </div>
          <span class="provider-evidence">
            isolation.components[&quot;{isolation.configKey}&quot;].providers names{' '}
            {isolation.unknownProviders.join(', ')}, which{' '}
            {isolation.unknownProviders.length === 1 ? 'is' : 'are'} not in isolation.providers.
            Known providers:{' '}
            {isolation.knownProviders && isolation.knownProviders.length > 0
              ? isolation.knownProviders.join(', ')
              : '(none)'}
            .
          </span>
        </div>
      )}
      {cards.map((card) => (
        <div class="provider-card" key={card.name}>
          <div class="provider-head">
            <strong>{card.name}</strong>
            <span class={card.state === 'failed' ? 'badge badge-error' : 'badge badge-ok'}>
              {card.badge}
            </span>
          </div>
          {card.evidence.map((line) => (
            <span class="provider-evidence" key={line}>
              {line}
            </span>
          ))}
          {card.evidence.length === 0 && !card.message && (
            <span class="provider-evidence">Configured for every component</span>
          )}
          {card.message && <span class="provider-evidence">{card.message}</span>}
        </div>
      ))}
      {uncovered.map((need) => (
        <div class="provider-card" key={need.evidence}>
          <div class="provider-head">
            <strong>{need.provider ?? need.symbol}</strong>
            <span class="badge">Not configured</span>
          </div>
          <span class="provider-evidence">{need.evidence}</span>
          <span class="provider-evidence">
            {need.confidence === 'EXTRACTED' ? 'Extracted' : 'Inferred'} · add a wrapper under
            isolation.providers
          </span>
        </div>
      ))}
      {!routerNeeded(isolation) && (
        <div class="provider-card">
          <div class="provider-head">
            <strong>Router</strong>
            <span class="badge">Not needed</span>
          </div>
          <span class="provider-evidence">Not required by this component</span>
        </div>
      )}
      <button
        type="button"
        class="provider-config-toggle"
        aria-expanded={showConfig}
        onClick={() => setShowConfig(!showConfig)}
      >
        <span>{showConfig ? '⌄' : '›'} View configuration</span>
        <span class="provider-evidence">snoop.config.ts</span>
      </button>
      {showConfig && (
        <div class="provider-card provider-config">
          <span class="provider-evidence">
            {isolation.configKey
              ? `Override: isolation.components["${isolation.configKey}"]`
              : 'No per-component override. Global isolation.providers apply.'}
          </span>
          {isolation.providers.map((provider) => (
            <span class="provider-evidence" key={provider.name}>
              {provider.name} · {provider.module}
            </span>
          ))}
          {fixtures.length > 0 && (
            <span class="provider-evidence">Fixtures: {fixtures.join(', ')}</span>
          )}
        </div>
      )}
    </div>
  );
}
