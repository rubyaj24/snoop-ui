import type {
  ElementDetail,
  MatchedDeclaration,
  MatchedRule,
  MeasuredElement,
  Rect,
} from './protocol.js';
import {
  PSEUDO_ATTRIBUTE,
  PSEUDO_STYLE_ATTRIBUTE,
  rewritePseudoSelector,
  splitSelectorList,
} from '../styles/selector.js';

/**
 * Computed style properties captured for the selected element. The list is
 * deliberately small: the agent sends full style detail for one element at a
 * time, and the style resolver (M4) adds provenance on top of these values.
 */
export const STYLE_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
  'box-sizing',
  'overflow',
  'z-index',
  'opacity',
  'color',
  'background-color',
  'box-shadow',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
  'white-space',
  'flex-direction',
  'flex-wrap',
  'justify-content',
  'align-items',
  'gap',
  'grid-template-columns',
  'grid-template-rows',
  'transform',
] as const;

/**
 * Collect the geometry of every tagged element that is currently rendered.
 *
 * Only visible elements are measured: the agent runs inside the host app and
 * must stay cheap.
 */
export function collectMeasuredElements(doc: Document, view: Window): MeasuredElement[] {
  const elements = doc.querySelectorAll('[data-snoop-src]');
  const measured: MeasuredElement[] = [];

  for (const element of elements) {
    const src = element.getAttribute('data-snoop-src');
    if (!src || !isVisible(element, view)) {
      continue;
    }

    const tag = element.tagName.toLowerCase();
    const rect = toRect(element.getBoundingClientRect());

    // Collect console.error calls in this element's subtree
    const consoleErrors: string[] = [];
    const errorElements = element.querySelectorAll('[data-snoop-console-error]');
    for (const errEl of errorElements) {
      const msg = errEl.getAttribute('data-snoop-console-error');
      if (msg) consoleErrors.push(msg);
    }

    // Check if this is an error boundary that caught an error
    const errorBoundary = element.hasAttribute('data-snoop-error-boundary');

    // For images, capture naturalWidth (0 means failed load)
    const naturalWidth = tag === 'img' ? (element as HTMLImageElement).naturalWidth : undefined;

    measured.push({
      src,
      tag,
      rect,
      consoleErrors: consoleErrors.length > 0 ? consoleErrors : undefined,
      naturalWidth,
      errorBoundary,
    });
  }

  return measured;
}

export const MAX_MATCHED_RULES = 250;

/** Capture the full detail of a single element. */
export function describeElement(element: Element, view: Window): ElementDetail | undefined {
  const src = element.getAttribute('data-snoop-src');
  if (!src) {
    return undefined;
  }

  const computed = view.getComputedStyle(element);
  const style: Record<string, string> = {};

  for (const property of STYLE_PROPERTIES) {
    const value = computed.getPropertyValue(property);
    if (value) {
      style[property] = value;
    }
  }

  // Collect computed colors for contrast calculation
  const computedColor = computed.getPropertyValue('color') || undefined;
  const computedBackgroundColor = computed.getPropertyValue('background-color') || undefined;

  return {
    src,
    tag: element.tagName.toLowerCase(),
    rect: toRect(element.getBoundingClientRect()),
    style,
    classes: classNames(element),
    inlineStyle: collectInlineStyle(element),
    matchedRules: collectMatchedRules(element, documentOf(element, view)),
    computedColor,
    computedBackgroundColor,
  };
}

/**
 * Read every stylesheet rule that matches the element. The browser CSSOM is the
 * source of truth; the static index only labels where the winning rule lives.
 */
export function collectMatchedRules(element: Element, doc: Document | undefined): MatchedRule[] {
  if (!doc?.styleSheets) {
    return [];
  }

  const matched: MatchedRule[] = [];
  let order = 0;

  const walk = (rules: CSSRuleList | undefined, atRules: string[]): void => {
    if (!rules) {
      return;
    }

    for (const rule of Array.from(rules)) {
      if (matched.length >= MAX_MATCHED_RULES) {
        return;
      }

      const styleRule = rule as CSSStyleRule;

      if (typeof styleRule.selectorText === 'string' && styleRule.style) {
        const currentOrder = order;
        order += 1;

        if (!matchesAny(element, styleRule.selectorText)) {
          continue;
        }

        const declarations = matchedDeclarations(styleRule.style);

        if (declarations.length > 0) {
          matched.push({
            selector: styleRule.selectorText,
            declarations,
            order: currentOrder,
            atRules,
          });
        }

        continue;
      }

      const grouping = rule as CSSGroupingRule;

      if (grouping.cssRules) {
        const label = groupingLabel(rule);
        walk(grouping.cssRules, label ? [...atRules, label] : atRules);
      }
    }
  };

  for (const sheet of Array.from(doc.styleSheets)) {
    if (sheet.disabled || isAgentSheet(sheet)) {
      continue;
    }

    let rules: CSSRuleList | undefined;

    try {
      rules = sheet.cssRules;
    } catch {
      // Cross-origin sheets cannot be inspected. They are out of scope.
      continue;
    }

    walk(rules, []);
  }

  return matched;
}

function matchedDeclarations(style: CSSStyleDeclaration): MatchedDeclaration[] {
  const declarations: MatchedDeclaration[] = [];

  for (const property of STYLE_PROPERTIES) {
    const value = style.getPropertyValue(property);

    if (!value) {
      continue;
    }

    declarations.push({
      property,
      value,
      important: style.getPropertyPriority(property) === 'important',
    });
  }

  return declarations;
}

function collectInlineStyle(element: Element): Record<string, string> {
  const style = (element as Element & { style?: CSSStyleDeclaration }).style;

  if (!style || typeof style.getPropertyValue !== 'function') {
    return {};
  }

  const declarations: Record<string, string> = {};

  for (const property of STYLE_PROPERTIES) {
    const value = style.getPropertyValue(property);

    if (value) {
      declarations[property] = value;
    }
  }

  return declarations;
}

function isAgentSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode as Element | null;
  return (
    !!owner &&
    typeof owner.hasAttribute === 'function' &&
    owner.hasAttribute(PSEUDO_STYLE_ATTRIBUTE)
  );
}

function matchesAny(element: Element, selector: string): boolean {
  // A forced element also matches the rules its forced pseudo-classes select.
  const forced = element.hasAttribute?.(PSEUDO_ATTRIBUTE) ?? false;

  for (const part of splitSelectorList(selector)) {
    const candidate = part.trim();

    if (!candidate) {
      continue;
    }

    try {
      if (element.matches(candidate)) {
        return true;
      }

      const rewritten = forced ? rewritePseudoSelector(candidate) : undefined;

      if (rewritten && element.matches(rewritten)) {
        return true;
      }
    } catch {
      // A selector the browser cannot match (for example a pseudo-element) is
      // not a reason to drop the rest of the stylesheet.
    }
  }

  return false;
}

export function groupingLabel(rule: CSSRule): string | undefined {
  const media = (rule as CSSMediaRule).media;

  if (media && typeof media.mediaText === 'string') {
    return `@media ${media.mediaText}`;
  }

  const condition = (rule as CSSSupportsRule).conditionText;

  if (typeof condition === 'string') {
    const name = rule.constructor?.name ?? '';
    return name.includes('Container') ? `@container ${condition}` : `@supports ${condition}`;
  }

  const layer = (rule as CSSLayerBlockRule).name;

  if (typeof layer === 'string' && layer.length > 0) {
    return `@layer ${layer}`;
  }

  return undefined;
}

function classNames(element: Element): string[] {
  const value = element.getAttribute('class');
  return value ? value.split(/\s+/).filter(Boolean) : [];
}

function documentOf(element: Element, view: Window): Document | undefined {
  return (element as Element & { ownerDocument?: Document }).ownerDocument ?? view.document;
}

/** An element counts as rendered when it has a box and is not hidden. */
export function isVisible(element: Element, view: Window): boolean {
  const rect = element.getBoundingClientRect();

  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }

  const computed = view.getComputedStyle(element);

  if (computed.getPropertyValue('display') === 'none') {
    return false;
  }

  const visibility = computed.getPropertyValue('visibility');
  if (visibility === 'hidden' || visibility === 'collapse') {
    return false;
  }

  if (computed.getPropertyValue('opacity') === '0') {
    return false;
  }

  return true;
}

/** Walk up from an event target to the closest tagged element. */
export function findSourceElement(target: EventTarget | null): Element | undefined {
  let current = target as (Element & { parentElement?: Element | null }) | null;

  while (current && typeof current.getAttribute === 'function') {
    if (current.getAttribute('data-snoop-src')) {
      return current;
    }

    current = current.parentElement ?? null;
  }

  return undefined;
}

export function toRect(rect: DOMRect): Rect {
  return {
    x: round(rect.x),
    y: round(rect.y),
    width: round(rect.width),
    height: round(rect.height),
    top: round(rect.top),
    left: round(rect.left),
    right: round(rect.right),
    bottom: round(rect.bottom),
  };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
