import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ElementDetail } from '../runtime/protocol.js';
import { compareSpecificity, specificityOf, type Specificity } from '../styles/selector.js';
import { createStyleIndexer, type StyleSource } from '../styles/provenance.js';

export interface CascadeInput {
  _manifest: Manifest;
  styleIndex: StyleIndex;
  elementSrc: string;
  elementDetail: ElementDetail;
}

export interface CascadeEntry {
  elementSrc: string;
  property: string;
  computedValue: string;
  winningSource: StyleSource;
  losingSources: StyleSource[];
  specificity: Specificity;
  layer: string | undefined;
  inherited: boolean;
}

/**
 * Compute the cascade for a single element.
 * Returns one entry per computed property showing the winning declaration
 * and all losing declarations with their specificity and source.
 */
export function computeCascade(input: CascadeInput): CascadeEntry[] {
  const { _manifest, styleIndex, elementSrc, elementDetail } = input;
  const indexer = createStyleIndexer(styleIndex);
  const provenance = indexer.resolve(elementDetail);

  const entries: CascadeEntry[] = [];

  for (const [property, computedValue] of Object.entries(elementDetail.style)) {
    const winningSource = provenance[property];

    if (!winningSource) {
      // No source found - likely inherited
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
    const candidates = findCandidates(property, elementDetail, styleIndex);

    // Sort by cascade order: importance > specificity > source order
    candidates.sort((a, b) => compareCascade(a, b));

    const winner = candidates[0];
    if (!winner) {
      // No candidates found - should not happen since we checked winningSource above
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

function findCandidates(
  property: string,
  detail: ElementDetail,
  _styleIndex: StyleIndex,
): CascadeCandidate[] {
  const candidates: CascadeCandidate[] = [];

  // Inline style
  if (detail.inlineStyle[property] !== undefined) {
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
      value: detail.inlineStyle[property] ?? '',
    });
  }

  // Matched rules from browser
  for (const rule of detail.matchedRules ?? []) {
    for (const declaration of rule.declarations) {
      if (declaration.property !== property) continue;

      candidates.push({
        selector: rule.selector,
        specificity: specificityOf(rule.selector),
        important: declaration.important,
        order: rule.order,
        layer: extractLayer(rule.atRules),
        atRules: rule.atRules,
        source: undefined, // Will be resolved via provenance
        value: declaration.value,
      });
    }
  }

  return candidates;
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

/**
 * Compute cascade for all elements in the manifest (used for full-manifest cascade).
 * This is more expensive and typically only used for the /ui/cascade page.
 */
export function computeFullCascade(
  manifest: Manifest,
  styleIndex: StyleIndex,
  measuredElements: ElementDetail[],
): Map<string, CascadeEntry[]> {
  const result = new Map<string, CascadeEntry[]>();

  for (const detail of measuredElements) {
    const src = detail.src;
    const entries = computeCascade({
      _manifest: manifest,
      styleIndex,
      elementSrc: src,
      elementDetail: detail,
    });
    result.set(src, entries);
  }

  return result;
}
