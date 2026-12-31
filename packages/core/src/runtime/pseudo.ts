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

  // `parent` is the resolved selector of the enclosing style rule, set while
  // walking natively nested rules such as Tailwind v4's `.hover\:x { &:hover {} }`.
  const walk = (rules: CSSRuleList | undefined, atRules: string[], parent?: string): void => {
    if (!rules) {
      return;
    }

    const emit = (selectors: string[], cssText: string): void => {
      const rewritten = selectors
        .map((part) => rewritePseudoSelector(part.trim()))
        .filter((part): part is string => part !== undefined);

      if (rewritten.length > 0 && cssText) {
        const body = `${rewritten.join(', ')} { ${cssText} }`;
        out.push(atRules.reduceRight((inner, at) => `${at} { ${inner} }`, body));
      }
    };

    for (const rule of Array.from(rules)) {
      const styleRule = rule as CSSStyleRule;

      if (typeof styleRule.selectorText === 'string' && styleRule.style) {
        const selectors = splitSelectorList(styleRule.selectorText).map((part) =>
          parent ? resolveNested(part.trim(), parent) : part.trim(),
        );

        emit(selectors, styleRule.style.cssText);

        if (styleRule.cssRules && styleRule.cssRules.length > 0) {
          walk(styleRule.cssRules, atRules, selectors.join(', '));
        }

        continue;
      }

      if (parent && styleRule.style && !('cssRules' in rule)) {
        // Declarations nested directly in a style rule (CSSNestedDeclarations).
        emit([parent], styleRule.style.cssText);
        continue;
      }

      const grouping = rule as CSSGroupingRule;

      if (grouping.cssRules) {
        const label = groupingLabel(rule);
        walk(grouping.cssRules, label ? [...atRules, label] : atRules, parent);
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

/** Replace `&` in a nested selector with its parent, or prefix the parent for a descendant. */
function resolveNested(selector: string, parent: string): string {
  const scope = `:is(${parent})`;
  return selector.includes('&') ? selector.replaceAll('&', scope) : `${scope} ${selector}`;
}

/**
 * Cheap fingerprint of the page's stylesheets. It changes when a sheet is
 * added, removed, or its text or rule count changes (for example after CSS HMR).
 */
function sheetSignature(doc: Document): string {
  const parts: string[] = [];

  for (const sheet of Array.from(doc.styleSheets ?? [])) {
    const owner = sheet.ownerNode as Element | null;

    if (owner?.hasAttribute?.(PSEUDO_STYLE_ATTRIBUTE)) {
      continue;
    }

    let count = -1;

    try {
      count = sheet.cssRules.length;
    } catch {
      // Unreadable sheet.
    }

    parts.push(`${count}:${owner?.textContent?.length ?? 0}:${sheet.disabled ? 1 : 0}`);
  }

  return parts.join('|');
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
  /** Stylesheet fingerprint the generated CSS was built from. */
  let signature = '';

  const ensureStyle = (): HTMLStyleElement => {
    if (!style || !style.isConnected) {
      style = doc.createElement('style');
      style.setAttribute(PSEUDO_STYLE_ATTRIBUTE, '');
      (doc.head ?? doc.documentElement).appendChild(style);
    }

    return style;
  };

  const apply = (): void => {
    // Rebuild when the app's CSS changed since the copy was made (CSS HMR).
    if (forced.size > 0 && style) {
      const current = sheetSignature(doc);

      if (current !== signature) {
        signature = current;
        style.textContent = buildPseudoCss(doc);
      }
    }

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
      signature = sheetSignature(doc);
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
