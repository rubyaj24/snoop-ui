import postcss, {
  type AtRule,
  type ChildNode,
  type Container,
  type Declaration,
  type Document,
  type Rule,
} from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { normalizeSelector } from './selector.js';
import type { StyleDeclaration, StyleRule } from '../schema/styles.js';
import { createHash } from 'node:crypto';

export interface ParseStyleSheetOptions {
  /** Generated class name -> original class name, from Vite's CSS Modules output. */
  classMap?: Record<string, string>;
}

export interface ParsedStyleSheet {
  rules: StyleRule[];
  /** CSS custom properties found in the sheet, including `@theme` values. */
  tokens: Record<string, string>;
  /** The sheet references Tailwind (`@tailwind` or `@import "tailwindcss"`). */
  tailwind: boolean;
  /** The sheet declares a Tailwind v4 `@theme` block. */
  theme: boolean;
}

/**
 * Parse one stylesheet into the static style index. The browser CSSOM remains
 * the source of truth for computed values; this only records where a rule and
 * its declarations live in source.
 */
export function parseStyleSheet(
  file: string,
  source: string,
  options: ParseStyleSheetOptions = {},
): ParsedStyleSheet {
  const root = postcss.parse(source, { from: file });
  const rules: StyleRule[] = [];
  const tokens: Record<string, string> = {};
  let tailwind = false;
  let theme = false;

  root.walkAtRules((atRule) => {
    if (atRule.name === 'tailwind') {
      tailwind = true;
    }

    if (atRule.name === 'theme') {
      theme = true;
    }

    if (atRule.name === 'import' && /(^|["'\s])tailwindcss(\/|["'\s]|$)/.test(atRule.params)) {
      tailwind = true;
    }
  });

  root.walkDecls((declaration) => {
    if (declaration.prop.startsWith('--')) {
      tokens[declaration.prop] = declaration.value.trim();
    }
  });

  root.walkRules((rule) => {
    if (isKeyframeRule(rule)) {
      return;
    }

    const selector = normalizeSelector(rule.selector);

    if (!selector) {
      return;
    }

    const declarations = directDeclarations(rule);

    if (declarations.length === 0) {
      return;
    }

    const runtimeSelector = options.classMap
      ? rewriteClasses(selector, options.classMap)
      : undefined;
    const normalizedRuntime = runtimeSelector ? normalizeSelector(runtimeSelector) : undefined;

    const ruleId = createHash('sha256')
      .update(`${file}|${selector}|${rule.source?.start?.line ?? 1}`)
      .digest('hex')
      .slice(0, 16);

    rules.push({
      id: ruleId,
      file,
      selector,
      ...(normalizedRuntime && normalizedRuntime !== selector
        ? { runtimeSelector: normalizedRuntime }
        : {}),
      declarations,
      atRules: enclosingAtRules(rule),
      module: file.endsWith('.module.css'),
      line: rule.source?.start?.line ?? 1,
      col: rule.source?.start?.column ?? 1,
    });
  });

  return { rules, tokens, tailwind, theme };
}

/** Walk up the tree to the conditional at-rule wrappers around a rule. */
function enclosingAtRules(node: ChildNode): string[] {
  const atRules: string[] = [];
  let parent: Container | Document | undefined = node.parent;

  while (parent) {
    if (parent.type === 'atrule') {
      const atRule = parent as AtRule;

      if (atRule.name === 'media' || atRule.name === 'supports' || atRule.name === 'container') {
        atRules.unshift(`@${atRule.name} ${atRule.params}`);
      } else if (atRule.name === 'layer') {
        atRules.unshift(`@layer ${atRule.params}`);
      }
    }

    parent = parent.parent;
  }

  return atRules;
}

function directDeclarations(rule: Rule): StyleDeclaration[] {
  const declarations: StyleDeclaration[] = [];

  for (const node of rule.nodes ?? []) {
    if (node.type !== 'decl') {
      continue;
    }

    const declaration = node as Declaration;

    if (declaration.prop === 'composes') {
      continue;
    }

    declarations.push({
      property: declaration.prop,
      value: declaration.value,
      important: declaration.important ?? false,
      line: declaration.source?.start?.line ?? rule.source?.start?.line ?? 1,
      col: declaration.source?.start?.column ?? rule.source?.start?.column ?? 1,
    });
  }

  return declarations;
}

function isKeyframeRule(rule: Rule): boolean {
  let parent: Container | Document | undefined = rule.parent;

  while (parent) {
    if (parent.type === 'atrule') {
      const name = (parent as AtRule).name.toLowerCase();
      if (name === 'keyframes' || name.endsWith('-keyframes')) {
        return true;
      }
    }

    parent = parent.parent;
  }

  return false;
}

/** Rename classes in a selector using Vite's generated CSS Modules names. */
export function rewriteClasses(selector: string, classMap: Record<string, string>): string {
  try {
    return selectorParser((root) => {
      root.walkClasses((node) => {
        const replacement = classMap[node.value];
        if (replacement) {
          node.value = replacement;
        }
      });
    }).processSync(selector);
  } catch {
    return selector;
  }
}
