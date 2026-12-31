/**
 * Selector helpers shared by the static CSS parser and the dashboard. They are
 * deliberately dependency-free so they can run in the browser dashboard and in
 * the Node tests without pulling PostCSS into the client bundle.
 */
export interface Specificity {
  id: number;
  class: number;
  type: number;
}

/**
 * Normalize a selector list for lookup. Whitespace and spaces around
 * combinators are insignificant, but the contents of strings, attribute
 * selectors, and pseudo-class arguments are preserved.
 */
export function normalizeSelector(selector: string): string {
  return splitSelectorList(selector)
    .map(normalizeComplexSelector)
    .filter((part) => part.length > 0)
    .join(', ');
}

/** Split a selector list on top-level commas, ignoring commas in functions. */
export function splitSelectorList(selector: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | undefined;
  let brackets = 0;
  let parentheses = 0;

  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index] as string;

    if (quote) {
      current += character;
      if (character === '\\') {
        const next = selector[index + 1];
        if (next !== undefined) {
          current += next;
          index += 1;
        }
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      current += character;
      continue;
    }

    if (character === '[') {
      brackets += 1;
    } else if (character === ']') {
      brackets = Math.max(0, brackets - 1);
    } else if (character === '(') {
      parentheses += 1;
    } else if (character === ')') {
      parentheses = Math.max(0, parentheses - 1);
    }

    if (character === ',' && brackets === 0 && parentheses === 0) {
      parts.push(current);
      current = '';
      continue;
    }

    current += character;
  }

  parts.push(current);
  return parts;
}

function normalizeComplexSelector(selector: string): string {
  let output = '';
  let quote: string | undefined;
  let brackets = 0;
  let parentheses = 0;
  let pendingSpace = false;

  const flushSpace = () => {
    if (pendingSpace && output.length > 0 && !/[\s>+~|]$/.test(output)) {
      output += ' ';
    }
    pendingSpace = false;
  };

  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index] as string;

    if (quote) {
      output += character;
      if (character === '\\') {
        const next = selector[index + 1];
        if (next !== undefined) {
          output += next;
          index += 1;
        }
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      flushSpace();
      quote = character;
      output += character;
      continue;
    }

    if (character === '[') {
      flushSpace();
      brackets += 1;
      output += character;
      continue;
    }

    if (character === ']') {
      brackets = Math.max(0, brackets - 1);
      output += character;
      continue;
    }

    if (character === '(') {
      flushSpace();
      parentheses += 1;
      output += character;
      continue;
    }

    if (character === ')') {
      parentheses = Math.max(0, parentheses - 1);
      output += character;
      continue;
    }

    if (brackets > 0 || parentheses > 0) {
      output += character;
      continue;
    }

    if (/\s/.test(character)) {
      pendingSpace = true;
      continue;
    }

    if (character === '>' || character === '+' || character === '~') {
      output = output.replace(/\s+$/, '');
      output += character;
      pendingSpace = false;
      continue;
    }

    if (character === '|' && selector[index + 1] === '|') {
      output = output.replace(/\s+$/, '');
      output += '||';
      pendingSpace = false;
      index += 1;
      continue;
    }

    flushSpace();
    output += character;
  }

  return output.trim();
}

const LEGACY_PSEUDO_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);

/**
 * Compute selector specificity with a small, dependency-free parser. The
 * cascade only needs the values to be ordered correctly; this follows the
 * Selectors Level 4 rules for `:is`, `:not`, `:has`, `:where`, and
 * `:nth-child(… of …)`.
 */
export function specificityOf(selector: string): Specificity {
  let best: Specificity = { id: 0, class: 0, type: 0 };

  for (const part of splitSelectorList(selector)) {
    const value = specificityOfComplexSelector(part);
    if (compareSpecificity(value, best) > 0) {
      best = value;
    }
  }

  return best;
}

export function compareSpecificity(a: Specificity, b: Specificity): number {
  return a.id - b.id || a.class - b.class || a.type - b.type;
}

function specificityOfComplexSelector(selector: string): Specificity {
  const result: Specificity = { id: 0, class: 0, type: 0 };
  let index = 0;

  while (index < selector.length) {
    const character = selector[index] as string;

    if (/\s/.test(character) || character === '>' || character === '+' || character === '~') {
      index += 1;
      continue;
    }

    if (character === ',' || character === '*') {
      index += 1;
      continue;
    }

    if (character === '"' || character === "'") {
      index = skipString(selector, index);
      continue;
    }

    if (character === '[') {
      result.class += 1;
      index = skipBalanced(selector, index, '[', ']');
      continue;
    }

    if (character === '#') {
      result.id += 1;
      index = skipIdentifier(selector, index + 1);
      continue;
    }

    if (character === '.') {
      result.class += 1;
      index = skipIdentifier(selector, index + 1);
      continue;
    }

    if (character === ':') {
      const doubleColon = selector[index + 1] === ':';
      const nameStart = index + (doubleColon ? 2 : 1);
      const nameEnd = skipIdentifier(selector, nameStart);
      const name = selector.slice(nameStart, nameEnd).toLowerCase();

      if (doubleColon || LEGACY_PSEUDO_ELEMENTS.has(name)) {
        result.type += 1;
        index = nameEnd;
        if (selector[index] === '(') {
          index = skipBalanced(selector, index, '(', ')');
        }
        continue;
      }

      if (selector[nameEnd] === '(') {
        const argumentEnd = skipBalanced(selector, nameEnd, '(', ')');
        const argument = selector.slice(nameEnd + 1, argumentEnd - 1);

        if (name === 'where') {
          // Zero specificity, including the arguments.
        } else if (name === 'is' || name === 'not' || name === 'has') {
          addInPlace(result, maxSpecificity(argument));
        } else if (name === 'nth-child' || name === 'nth-last-child') {
          result.class += 1;
          const ofIndex = findNthOf(argument);
          if (ofIndex >= 0) {
            addInPlace(result, maxSpecificity(argument.slice(ofIndex)));
          }
        } else {
          result.class += 1;
        }

        index = argumentEnd;
        continue;
      }

      result.class += 1;
      index = nameEnd;
      continue;
    }

    if (character === '\\') {
      result.type += 1;
      index = skipIdentifier(selector, index);
      continue;
    }

    if (character === '&') {
      index += 1;
      continue;
    }

    if (isIdentifierStart(character)) {
      const end = skipIdentifier(selector, index);
      // A namespace prefix (`svg|rect`) is not an element of its own.
      if (selector[end] === '|' && selector[end + 1] !== '|') {
        index = end + 1;
        continue;
      }

      result.type += 1;
      index = end;
      continue;
    }

    index += 1;
  }

  return result;
}

function maxSpecificity(selectorList: string): Specificity {
  let best: Specificity = { id: 0, class: 0, type: 0 };

  for (const part of splitSelectorList(selectorList)) {
    const value = specificityOfComplexSelector(part);
    if (compareSpecificity(value, best) > 0) {
      best = value;
    }
  }

  return best;
}

function addInPlace(target: Specificity, value: Specificity): void {
  target.id += value.id;
  target.class += value.class;
  target.type += value.type;
}

/** Find the top-level `of` keyword in an `:nth-child(… of …)` argument. */
function findNthOf(argument: string): number {
  let quote: string | undefined;
  let brackets = 0;
  let parentheses = 0;

  for (let index = 0; index < argument.length; index += 1) {
    const character = argument[index] as string;

    if (quote) {
      if (character === '\\') {
        index += 1;
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }

    if (character === '[') {
      brackets += 1;
    } else if (character === ']') {
      brackets = Math.max(0, brackets - 1);
    } else if (character === '(') {
      parentheses += 1;
    } else if (character === ')') {
      parentheses = Math.max(0, parentheses - 1);
    } else if (
      brackets === 0 &&
      parentheses === 0 &&
      character.toLowerCase() === 'o' &&
      argument[index + 1]?.toLowerCase() === 'f' &&
      /\s/.test(argument[index - 1] ?? ' ') &&
      /[\s.:#[]/.test(argument[index + 2] ?? ' ')
    ) {
      return index + 2;
    }
  }

  return -1;
}

function skipString(value: string, start: number): number {
  const quote = value[start];
  let index = start + 1;

  while (index < value.length) {
    if (value[index] === '\\') {
      index += 2;
      continue;
    }

    if (value[index] === quote) {
      return index + 1;
    }

    index += 1;
  }

  return value.length;
}

function skipBalanced(value: string, start: number, open: string, close: string): number {
  let depth = 0;
  let quote: string | undefined;

  for (let index = start; index < value.length; index += 1) {
    const character = value[index] as string;

    if (quote) {
      if (character === '\\') {
        index += 1;
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }

    if (character === open) {
      depth += 1;
    } else if (character === close) {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }

  return value.length;
}

function skipIdentifier(value: string, start: number): number {
  let index = start;

  while (index < value.length) {
    const character = value[index] as string;

    if (character === '\\') {
      index += 2;
      continue;
    }

    if (!isIdentifierCharacter(character)) {
      return index;
    }

    index += 1;
  }

  return index;
}

function isIdentifierStart(character: string): boolean {
  return /[a-zA-Z_\u0080-\uffff-]/.test(character);
}

function isIdentifierCharacter(character: string): boolean {
  return /[a-zA-Z0-9_\u0080-\uffff-]/.test(character);
}

/** Attribute the agent sets on an element to force pseudo-states on it. */
export const PSEUDO_ATTRIBUTE = 'data-snoop-pseudo';

/** Marks the one <style> element the agent owns for forced pseudo-states. */
export const PSEUDO_STYLE_ATTRIBUTE = 'data-snoop-pseudo-style';

const FORCEABLE_PSEUDO = /(?<!\\):(focus-visible|focus-within|hover|focus|active)(?![\w-])/g;

/**
 * Rewrite the forceable pseudo-classes (`:hover`, `:focus`, `:active`,
 * `:focus-visible`, `:focus-within`) in one complex selector to the attribute
 * selector the agent sets on a forced element. Returns undefined when the
 * selector has none of them. The attribute selector has the same specificity
 * as the pseudo-class it replaces.
 */
export function rewritePseudoSelector(selector: string): string | undefined {
  FORCEABLE_PSEUDO.lastIndex = 0;

  if (!FORCEABLE_PSEUDO.test(selector)) {
    return undefined;
  }

  return selector.replace(FORCEABLE_PSEUDO, `[${PSEUDO_ATTRIBUTE}~="$1"]`);
}
