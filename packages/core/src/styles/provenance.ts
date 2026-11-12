import type { Confidence } from '../schema/common.js';
import type { InlineStyle, StyleDeclaration, StyleIndex, StyleRule } from '../schema/styles.js';
import type { ElementDetail, MatchedRule } from '../runtime/protocol.js';
import { parseSourceLocation } from '../scanner/containment.js';
import {
  compareSpecificity,
  normalizeSelector,
  specificityOf,
  type Specificity,
} from './selector.js';

export type StyleSourceKind = 'inline' | 'stylesheet' | 'css-module' | 'tailwind' | 'unknown';

export interface StyleSource {
  kind: StyleSourceKind;
  confidence: Confidence;
  file?: string;
  line?: number;
  col?: number;
  selector?: string;
  atRules?: string[];
  /** Number of static rules that matched the same selector and property. */
  candidates?: number;
}

export type StyleProvenance = Record<string, StyleSource>;

export interface StyleIndexer {
  resolve(detail: ElementDetail): StyleProvenance;
}

interface StaticMatch {
  rule: StyleRule;
  declaration: StyleDeclaration;
}

interface Candidate {
  rule?: MatchedRule;
  declaration: MatchedDeclarationLike;
  specificity: Specificity;
  important: boolean;
  order: number;
  inline: boolean;
}

interface MatchedDeclarationLike {
  property: string;
  value: string;
  important: boolean;
}

/**
 * Combine the browser's matched rules with the static CSS index. The browser
 * decides the winning declaration; the index says where that declaration was
 * written. Ambiguity is reported as INFERRED instead of guessed.
 */
export function createStyleIndexer(index: StyleIndex): StyleIndexer {
  const staticRules = new Map<string, StaticMatch[]>();

  for (const rule of index.rules) {
    addRule(staticRules, rule.selector, rule);
    if (rule.runtimeSelector) {
      addRule(staticRules, rule.runtimeSelector, rule);
    }
  }

  const inlineBySrc = new Map<string, InlineStyle>();
  for (const inline of index.inlineStyles) {
    inlineBySrc.set(inline.src, inline);
  }

  return {
    resolve(detail: ElementDetail): StyleProvenance {
      const provenance: StyleProvenance = {};
      const matchedRules = detail.matchedRules ?? [];
      const inlineStyle = detail.inlineStyle ?? {};
      const classes = detail.classes ?? [];

      for (const [property, value] of Object.entries(detail.style)) {
        const candidates: Candidate[] = [];

        if (inlineStyle[property] !== undefined) {
          candidates.push({
            declaration: {
              property,
              value: inlineStyle[property] ?? value,
              important: false,
            },
            specificity: { id: 1_000_000, class: 0, type: 0 },
            important: false,
            order: Number.MAX_SAFE_INTEGER,
            inline: true,
          });
        }

        for (const rule of matchedRules) {
          for (const declaration of rule.declarations) {
            if (declaration.property !== property) {
              continue;
            }

            candidates.push({
              rule,
              declaration,
              specificity: specificityOf(rule.selector),
              important: declaration.important,
              order: rule.order,
              inline: false,
            });
          }
        }

        if (candidates.length === 0) {
          continue;
        }

        const winner = candidates.reduce((best, candidate) =>
          isBetter(candidate, best) ? candidate : best,
        );

        const source = winner.inline
          ? inlineSource(detail.src, inlineBySrc)
          : stylesheetSource(winner, staticRules, index, detail, classes);

        provenance[property] = source;
      }

      return provenance;
    },
  };
}

function addRule(target: Map<string, StaticMatch[]>, selector: string, rule: StyleRule): void {
  const key = normalizeSelector(selector);
  const list = target.get(key) ?? [];
  target.set(key, list);

  for (const declaration of rule.declarations) {
    list.push({ rule, declaration });
  }
}

function isBetter(candidate: Candidate, current: Candidate): boolean {
  if (candidate.important !== current.important) {
    return candidate.important;
  }

  const specificity = compareSpecificity(candidate.specificity, current.specificity);
  if (specificity !== 0) {
    return specificity > 0;
  }

  return candidate.order >= current.order;
}

function inlineSource(src: string, inlineBySrc: Map<string, InlineStyle>): StyleSource {
  const inline = inlineBySrc.get(src);

  if (inline) {
    return {
      kind: 'inline',
      file: inline.file,
      line: inline.range.start.line,
      col: inline.range.start.col,
      selector: 'style',
      confidence: inline.confidence,
    };
  }

  const location = parseSourceLocation(src);
  return {
    kind: 'inline',
    ...(location ? { file: location.file, line: location.line, col: location.col } : {}),
    selector: 'style',
    confidence: 'INFERRED',
  };
}

function stylesheetSource(
  winner: Candidate,
  staticRules: Map<string, StaticMatch[]>,
  index: StyleIndex,
  detail: ElementDetail,
  classes: string[],
): StyleSource {
  const rule = winner.rule;
  const selector = rule?.selector ?? 'style';
  const atRules = rule?.atRules ?? [];
  const matches = staticRules.get(normalizeSelector(selector)) ?? [];
  // The browser reports longhands (`padding-top`) while the source usually
  // writes the shorthand (`padding`). Prefer an exact property, then shorthands.
  const properties = [winner.declaration.property, ...shorthandsFor(winner.declaration.property)];
  const forProperty = matches
    .filter((match) => properties.includes(match.declaration.property))
    .sort(
      (a, b) =>
        properties.indexOf(a.declaration.property) - properties.indexOf(b.declaration.property),
    );

  if (forProperty.length > 0) {
    const exact = forProperty.find(
      (match) =>
        normalizeValue(match.declaration.value) === normalizeValue(winner.declaration.value),
    );
    const chosen = exact ?? (forProperty[0] as StaticMatch);
    const locations = new Set(
      forProperty.map((match) => `${match.rule.file}:${match.declaration.line}`),
    );
    const confidence: Confidence = locations.size === 1 ? 'EXTRACTED' : 'INFERRED';

    return {
      kind: chosen.rule.module ? 'css-module' : 'stylesheet',
      file: chosen.rule.file,
      line: chosen.declaration.line,
      col: chosen.declaration.col,
      selector,
      ...(atRules.length > 0 ? { atRules } : {}),
      ...(locations.size > 1 ? { candidates: locations.size } : {}),
      confidence,
    };
  }

  if (index.tailwind && isTailwindUtility(selector, classes)) {
    const location = parseSourceLocation(detail.src);
    return {
      kind: 'tailwind',
      ...(location ? { file: location.file, line: location.line, col: location.col } : {}),
      selector,
      ...(atRules.length > 0 ? { atRules } : {}),
      confidence: 'INFERRED',
    };
  }

  return {
    kind: 'unknown',
    selector,
    ...(atRules.length > 0 ? { atRules } : {}),
    confidence: 'INFERRED',
  };
}

/** Shorthand properties that can set the given longhand, most specific first. */
export function shorthandsFor(property: string): string[] {
  const shorthands: string[] = [];

  const box = /^(margin|padding)-(?:top|right|bottom|left)$/.exec(property);
  if (box?.[1]) {
    shorthands.push(box[1]);
  }

  const borderWidth = /^border-(top|right|bottom|left)-width$/.exec(property);
  if (borderWidth?.[1]) {
    shorthands.push(`border-${borderWidth[1]}`, 'border-width', 'border');
  }

  if (/^border-(?:top|bottom)-(?:left|right)-radius$/.test(property)) {
    shorthands.push('border-radius');
  }

  if (property === 'background-color') {
    shorthands.push('background');
  }

  if (property === 'flex-direction' || property === 'flex-wrap') {
    shorthands.push('flex-flow');
  }

  if (/^(?:row|column)-gap$/.test(property)) {
    shorthands.push('gap');
  }

  if (/^font-(?:size|weight|family)$|^line-height$/.test(property)) {
    shorthands.push('font');
  }

  if (property.startsWith('grid-template-')) {
    shorthands.push('grid-template', 'grid');
  }

  if (property.startsWith('overflow-')) {
    shorthands.push('overflow');
  }

  return shorthands;
}

function normalizeValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * A generated Tailwind utility is a single class selector that the element
 * actually carries, optionally with a variant pseudo-class. Dynamic class
 * names stay read-only: the element's source location is the best label.
 */
function isTailwindUtility(selector: string, classes: string[]): boolean {
  const match = /^\.((?:\\.|[^.#:[\]\s>+~])+)/.exec(selector);

  if (!match?.[1]) {
    return false;
  }

  const className = match[1].replace(/\\(.)/g, '$1');

  if (!classes.includes(className)) {
    return false;
  }

  // A bare element, id, or compound selector is not a Tailwind utility.
  const remainder = selector.slice(match[0].length);
  return /^(?::[a-zA-Z-]+(?:\([^)]*\))?)*$/.test(remainder);
}
