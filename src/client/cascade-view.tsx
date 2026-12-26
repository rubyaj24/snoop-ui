import { useMemo } from 'preact/hooks';
import type { Manifest } from '@snoopui/core/schema/manifest.js';
import type { InlineStyle, StyleIndex, StyleRule } from '@snoopui/core/schema/styles.js';
import type { ElementDetail } from '@snoopui/core/runtime/protocol.js';
import { formatLocation } from './insights.js';

// Browser-compatible cascade computation (copied from @snoopui/core/rules/cascade.ts)
interface Specificity {
  id: number;
  class: number;
  type: number;
}

interface StyleSource {
  kind: 'inline' | 'stylesheet' | 'css-module' | 'tailwind-v3' | 'tailwind-v4' | 'unknown';
  confidence: 'EXTRACTED' | 'INFERRED';
  file?: string;
  line?: number;
  col?: number;
  selector?: string;
  atRules?: string[];
  candidates?: number;
}

interface CascadeInput {
  _manifest: Manifest;
  styleIndex: StyleIndex;
  elementSrc: string;
  elementDetail: ElementDetail;
}

interface CascadeEntryLocal {
  elementSrc: string;
  property: string;
  computedValue: string;
  winningSource: StyleSource;
  losingSources: StyleSource[];
  specificity: Specificity;
  layer: string | undefined;
  inherited: boolean;
}

interface CascadeCandidate {
  selector: string;
  specificity: Specificity;
  important: boolean;
  order: number;
  layer: string | undefined;
  atRules: string[];
  source: StyleSource | undefined;
  value: string;
}

function specificityOf(selector: string): Specificity {
  let id = 0,
    classCount = 0,
    typeCount = 0;
  const parts = selector.split(/,/);
  for (const part of parts) {
    const simpleSelectors = part.match(/([#.][\w-]+)|(\*|[a-z][\w-]*)/gi) ?? [];
    for (const s of simpleSelectors) {
      if (s.startsWith('#')) id++;
      else if (s.startsWith('.')) classCount++;
      else if (s !== '*') typeCount++;
    }
  }
  return { id, class: classCount, type: typeCount };
}

function compareSpecificity(a: Specificity, b: Specificity): number {
  if (a.id !== b.id) return a.id - b.id;
  if (a.class !== b.class) return a.class - b.class;
  return a.type - b.type;
}

function extractLayer(atRules: string[]): string | undefined {
  for (const atRule of atRules) {
    const match = /^@layer\s+([^{]+)/.exec(atRule.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

function compareCascade(a: CascadeCandidate, b: CascadeCandidate): number {
  // 1. Importance
  if (a.important !== b.important) {
    return a.important ? -1 : 1;
  }

  // 2. Specificity
  const spec = compareSpecificity(a.specificity, b.specificity);
  if (spec !== 0) return spec > 0 ? -1 : 1;

  // 3. Layer order (if both have layers)
  if (a.layer && b.layer) {
    const layerOrder = ['base', 'components', 'utilities'];
    const aIdx = layerOrder.indexOf(a.layer);
    const bIdx = layerOrder.indexOf(b.layer);
    if (aIdx !== -1 && bIdx !== -1 && aIdx !== bIdx) {
      return aIdx - bIdx;
    }
  }

  // 4. Source order
  return a.order - b.order;
}

function createStyleIndexer(index: StyleIndex) {
  const staticRules = new Map<
    string,
    Array<{ rule: StyleRule; declaration: StyleRule['declarations'][number] | undefined }>
  >();

  for (const rule of index.rules) {
    if (!staticRules.has(rule.selector)) staticRules.set(rule.selector, []);
    staticRules.get(rule.selector)!.push({ rule, declaration: rule.declarations[0] });
    if (rule.runtimeSelector) {
      if (!staticRules.has(rule.runtimeSelector)) staticRules.set(rule.runtimeSelector, []);
      staticRules.get(rule.runtimeSelector)!.push({ rule, declaration: rule.declarations[0] });
    }
  }

  const inlineBySrc = new Map<string, InlineStyle>();
  for (const inline of index.inlineStyles) {
    inlineBySrc.set(inline.src, inline);
  }

  return {
    resolve(detail: ElementDetail) {
      const provenance: Record<string, StyleSource> = {};
      const matchedRules = detail.matchedRules ?? [];
      const inlineStyle = detail.inlineStyle ?? {};

      for (const property of Object.keys(detail.style)) {
        const candidates: CascadeCandidate[] = [];

        // Inline style
        if (inlineStyle[property] !== undefined) {
          candidates.push({
            selector: 'style',
            specificity: { id: 1_000_000, class: 0, type: 0 },
            important: false,
            order: Number.MAX_SAFE_INTEGER,
            layer: undefined,
            atRules: [],
            source: {
              kind: 'inline',
              confidence: 'EXTRACTED',
              selector: 'style',
            },
            value: inlineStyle[property],
          });
        }

        // Matched rules from browser
        for (const rule of matchedRules) {
          for (const declaration of rule.declarations) {
            if (declaration.property !== property) continue;

            candidates.push({
              selector: rule.selector,
              specificity: specificityOf(rule.selector),
              important: declaration.important,
              order: rule.order,
              layer: extractLayer(rule.atRules),
              atRules: rule.atRules,
              source: undefined,
              value: declaration.value,
            });
          }
        }

        // Sort by cascade order
        candidates.sort(compareCascade);

        const winner = candidates[0];
        if (!winner) {
          provenance[property] = {
            kind: 'unknown',
            confidence: 'INFERRED',
            selector: 'unknown',
          };
          continue;
        }

        // Find provenance for winner
        let source: StyleSource = {
          kind: 'unknown',
          confidence: 'INFERRED',
          selector: winner.selector,
        };

        if (winner.source) {
          source = winner.source;
        } else if (winner.selector !== 'style') {
          // Try to find in static index
          const staticMatches = staticRules.get(winner.selector) ?? [];
          const matchingDecl = staticMatches.find(
            (m) => m.declaration?.property === property && m.declaration.value === winner.value,
          );
          if (matchingDecl) {
            source = {
              kind: matchingDecl.rule.module ? 'css-module' : 'stylesheet',
              confidence: 'EXTRACTED',
              file: matchingDecl.rule.file,
              line: matchingDecl.declaration?.line,
              col: matchingDecl.declaration?.col,
              selector: matchingDecl.rule.selector,
              atRules: matchingDecl.rule.atRules,
            };
          }
        }

        provenance[property] = source;
      }

      return provenance;
    },
  };
}

function computeCascade(input: CascadeInput): CascadeEntryLocal[] {
  const { _manifest, styleIndex, elementSrc, elementDetail } = input;
  const indexer = createStyleIndexer(styleIndex);
  const provenance = indexer.resolve(elementDetail);

  const entries: CascadeEntryLocal[] = [];

  for (const [property, computedValue] of Object.entries(elementDetail.style)) {
    const winningSource = provenance[property];

    if (!winningSource) {
      entries.push({
        elementSrc,
        property,
        computedValue,
        winningSource: {
          kind: 'unknown',
          confidence: 'INFERRED',
          selector: 'inherited',
        },
        losingSources: [],
        specificity: { id: 0, class: 0, type: 0 },
        layer: undefined,
        inherited: true,
      });
      continue;
    }

    // Find all candidates for this property from matched rules
    const candidates: CascadeCandidate[] = [];

    // Inline style
    if (elementDetail.inlineStyle[property] !== undefined) {
      candidates.push({
        selector: 'style',
        specificity: { id: 1_000_000, class: 0, type: 0 },
        important: false,
        order: Number.MAX_SAFE_INTEGER,
        layer: undefined,
        atRules: [],
        source: {
          kind: 'inline',
          confidence: 'EXTRACTED',
          selector: 'style',
        },
        value: elementDetail.inlineStyle[property] ?? '',
      });
    }

    // Matched rules from browser
    for (const rule of elementDetail.matchedRules ?? []) {
      for (const declaration of rule.declarations) {
        if (declaration.property !== property) continue;

        candidates.push({
          selector: rule.selector,
          specificity: specificityOf(rule.selector),
          important: declaration.important,
          order: rule.order,
          layer: extractLayer(rule.atRules),
          atRules: rule.atRules,
          source: undefined,
          value: declaration.value,
        });
      }
    }

    // Sort by cascade order: importance > specificity > source order
    candidates.sort(compareCascade);

    const winner = candidates[0];
    if (!winner) {
      entries.push({
        elementSrc,
        property,
        computedValue,
        winningSource,
        losingSources: [],
        specificity: { id: 0, class: 0, type: 0 },
        layer: undefined,
        inherited: false,
      });
      continue;
    }

    const losing = candidates.slice(1);

    // Build losing sources with their provenance
    const losingSources: StyleSource[] = [];
    for (const candidate of losing) {
      const source = candidate.source ?? {
        kind: 'unknown' as const,
        confidence: 'INFERRED' as const,
        selector: candidate.selector,
      };
      losingSources.push(source);
    }

    entries.push({
      elementSrc,
      property,
      computedValue,
      winningSource,
      losingSources,
      specificity: winner.specificity,
      layer: winner.layer,
      inherited: false,
    });
  }

  return entries;
}

function formatSpecificity(spec: Specificity): string {
  return `${spec.id},${spec.class},${spec.type}`;
}

function confidenceBadge(confidence: 'EXTRACTED' | 'INFERRED'): string {
  return confidence === 'EXTRACTED' ? '✓ extracted' : '~ inferred';
}

function sourceKindLabel(kind: string): string {
  const labels: Record<string, string> = {
    inline: 'Inline style',
    'css-rule': 'Stylesheet rule',
    'css-module': 'CSS Module',
    'tailwind-v3': 'Tailwind v3',
    'tailwind-v4': 'Tailwind v4',
    unknown: 'Unknown',
    inherited: 'Inherited',
  };
  return labels[kind] || kind;
}

interface CascadeViewProps {
  manifest: Manifest | null;
  styleIndex: StyleIndex | null;
  selectedSources: readonly string[];
  elements: readonly {
    src: string;
    tag: string;
    rect: {
      x: number;
      y: number;
      width: number;
      height: number;
      top: number;
      left: number;
      right: number;
      bottom: number;
    };
  }[];
  detail: ElementDetail | null;
}

export function CascadeView({ manifest, styleIndex, selectedSources, detail }: CascadeViewProps) {
  const cascadeEntries = useMemo(() => {
    if (!manifest || !styleIndex || selectedSources.length === 0 || !detail) return [];
    if (!selectedSources.includes(detail.src)) return [];

    return computeCascade({
      _manifest: manifest,
      styleIndex,
      elementSrc: detail.src,
      elementDetail: detail,
    });
  }, [manifest, styleIndex, selectedSources, detail]);

  if (!manifest || !styleIndex) {
    return (
      <section class="cascade-view">
        <p class="muted-note">No manifest or style index available.</p>
      </section>
    );
  }

  if (selectedSources.length === 0) {
    return (
      <section class="cascade-view">
        <p class="muted-note">Select an element to see its cascade.</p>
      </section>
    );
  }

  if (!detail || !selectedSources.includes(detail.src)) {
    return (
      <section class="cascade-view">
        <p class="muted-note">Inspect an element to see its cascade.</p>
      </section>
    );
  }

  if (cascadeEntries.length === 0) {
    return (
      <section class="cascade-view">
        <p class="muted-note">No computed styles for this element.</p>
      </section>
    );
  }

  return (
    <section class="cascade-view">
      <header class="cascade-header">
        <h2>Cascade View</h2>
        <p class="cascade-description">
          CSS cascade for <code>{detail.tag}</code> ({detail.src.split('/').pop()}). Winning
          declaration first, then overridden declarations.
        </p>
      </header>

      <div class="cascade-filters">
        <label class="cascade-filter">
          <input
            type="checkbox"
            defaultChecked
            title="Show only properties with overridden declarations"
          />
          Show conflicts only
        </label>
        <label class="cascade-filter">
          <input type="checkbox" defaultChecked title="Show inherited properties" />
          Show inherited
        </label>
      </div>

      <div class="cascade-list">
        {cascadeEntries.map((entry) => (
          <div key={`${entry.property}-${entry.winningSource.selector}`} class="cascade-entry">
            <div class="cascade-entry-header">
              <span class="cascade-property">{entry.property}</span>
              <span class="cascade-value" title={entry.computedValue}>
                {entry.computedValue}
              </span>
              <span class="cascade-specificity" title="Specificity (ID, Class, Type)">
                {formatSpecificity(entry.specificity)}
              </span>
            </div>

            <div class="cascade-sources">
              {/* Winning source */}
              <div class="cascade-source cascade-winner">
                <span class="cascade-source-badge winner">WINNER</span>
                <div class="cascade-source-info">
                  <span class="cascade-source-kind">
                    {sourceKindLabel(entry.winningSource.kind)}
                  </span>
                  <span class="cascade-source-confidence">
                    {confidenceBadge(entry.winningSource.confidence)}
                  </span>
                  {entry.winningSource.kind !== 'unknown' && (
                    <span class="cascade-source-selector">{entry.winningSource.selector}</span>
                  )}
                  {entry.winningSource.file && (
                    <span class="cascade-source-file">
                      {formatLocation({
                        file: entry.winningSource.file,
                        line: entry.winningSource.line,
                      })}
                    </span>
                  )}
                  {entry.layer && <span class="cascade-layer">@layer {entry.layer}</span>}
                  {entry.inherited && <span class="cascade-layer inherited">inherited</span>}
                </div>
              </div>

              {/* Losing sources */}
              {entry.losingSources.length > 0 && (
                <details class="cascade-losing">
                  <summary>
                    <span>
                      {entry.losingSources.length} overridden declaration
                      {entry.losingSources.length > 1 ? 's' : ''}
                    </span>
                    <span class="chevron">▼</span>
                  </summary>
                  <div class="cascade-losing-list">
                    {entry.losingSources.map((source, idx) => (
                      <div key={idx} class="cascade-source cascade-loser">
                        <div class="cascade-source-info">
                          <span class="cascade-source-kind">{sourceKindLabel(source.kind)}</span>
                          <span class="cascade-source-confidence">
                            {confidenceBadge(source.confidence)}
                          </span>
                          {source.kind !== 'unknown' && (
                            <span class="cascade-source-selector">{source.selector}</span>
                          )}
                          {source.file && (
                            <span class="cascade-source-file">
                              {formatLocation({ file: source.file, line: source.line })}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export type { CascadeEntry } from '@snoopui/core/rules/cascade.js';
