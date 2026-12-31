import type { PseudoState } from './protocol.js';
import { groupingLabel } from './measure.js';
import {
  PSEUDO_ATTRIBUTE,
  PSEUDO_STYLE_ATTRIBUTE,
  rewritePseudoSelector,
  splitSelectorList,
} from '../styles/selector.js';

/**
 * Build a stylesheet that repeats every rule using :hover, :focus, :active,
 * :focus-visible or :focus-within with the pseudo-class replaced by the
 * attribute selector the agent sets on a forced element. Cross-origin sheets
 * and the agent's own sheet are skipped.
 */
export function buildPseudoCss(doc: Document): string {
  const out: string[] = [];

  const walk = (rules: CSSRuleList | undefined, atRules: string[]): void => {
    if (!rules) {
      return;
    }

    for (const rule of Array.from(rules)) {
      const styleRule = rule as CSSStyleRule;

      if (typeof styleRule.selectorText === 'string' && styleRule.style) {
        const selectors = splitSelectorList(styleRule.selectorText)
          .map((part) => rewritePseudoSelector(part.trim()))
          .filter((part): part is string => part !== undefined);

        if (selectors.length > 0 && styleRule.style.cssText) {
          const body = `${selectors.join(', ')} { ${styleRule.style.cssText} }`;
          out.push(atRules.reduceRight((inner, at) => `${at} { ${inner} }`, body));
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

  for (const sheet of Array.from(doc.styleSheets ?? [])) {
    const owner = sheet.ownerNode as Element | null;

    if (sheet.disabled || owner?.hasAttribute?.(PSEUDO_STYLE_ATTRIBUTE)) {
      continue;
    }

    try {
      walk(sheet.cssRules, []);
    } catch {
      // Cross-origin sheets cannot be read. They are out of scope.
    }
  }

  return out.join('\n');
}

export interface PseudoController {
  /** Turn one forced pseudo-state on or off for the element at `src`. */
  toggle(src: string, pseudo: PseudoState, enabled: boolean): void;
  /** Drop every forced state, for example when the selection changes. */
  clear(): void;
  /** Re-apply the forced states after the page re-rendered. */
  apply(): void;
  /** Forced states for `src`. */
  states(src: string): PseudoState[];
}

/**
 * Keeps forced pseudo-states for one preview document. At most one element is
 * forced at a time, the selected one; the generated stylesheet is rebuilt on
 * every change so it follows the app's current CSS.
 */
export function createPseudoController(
  doc: Document,
  find: (src: string) => Element | undefined,
): PseudoController {
  const forced = new Map<string, Set<PseudoState>>();
  let style: HTMLStyleElement | undefined;
  /** Elements this controller has set the attribute on. */
  let marked = new Set<Element>();

  const ensureStyle = (): HTMLStyleElement => {
    if (!style || !style.isConnected) {
      style = doc.createElement('style');
      style.setAttribute(PSEUDO_STYLE_ATTRIBUTE, '');
      (doc.head ?? doc.documentElement).appendChild(style);
    }

    return style;
  };

  const apply = (): void => {
    const wanted = new Map<Element, string>();

    for (const [src, states] of forced) {
      const element = find(src);

      if (element && states.size > 0) {
        wanted.set(element, [...states].join(' '));
      }
    }

    for (const stale of marked) {
      if (!wanted.has(stale)) {
        stale.removeAttribute(PSEUDO_ATTRIBUTE);
      }
    }

    for (const [element, value] of wanted) {
      if (element.getAttribute(PSEUDO_ATTRIBUTE) !== value) {
        element.setAttribute(PSEUDO_ATTRIBUTE, value);
      }
    }

    marked = new Set(wanted.keys());
  };

  const rebuild = (): void => {
    if (forced.size === 0) {
      if (style) {
        style.textContent = '';
      }
    } else {
      ensureStyle().textContent = buildPseudoCss(doc);
    }

    apply();
  };

  return {
    toggle(src, pseudo, enabled) {
      // Only the selected element is forced, so a different src replaces it.
      for (const other of [...forced.keys()]) {
        if (other !== src) {
          forced.delete(other);
        }
      }

      const set = forced.get(src) ?? new Set<PseudoState>();

      if (enabled) {
        set.add(pseudo);
      } else {
        set.delete(pseudo);
      }

      if (set.size === 0) {
        forced.delete(src);
      } else {
        forced.set(src, set);
      }

      rebuild();
    },
    clear() {
      if (forced.size === 0) {
        return;
      }

      forced.clear();
      rebuild();
    },
    apply,
    states: (src) => [...(forced.get(src) ?? [])],
  };
}
