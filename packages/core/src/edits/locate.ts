import { parse as parseSource } from '@babel/parser';
import traverseModule from '@babel/traverse';
import type { File, JSXOpeningElement } from '@babel/types';
import { parserPlugins } from '../runtime/tagging.js';

/**
 * `@babel/traverse` ships CommonJS. Depending on how a bundler handles the
 * interop, the default import is either the traverse function itself or a
 * module object with a `default` property.
 */
const traverse =
  typeof traverseModule === 'function'
    ? traverseModule
    : (traverseModule as unknown as { default: typeof traverseModule }).default;

export interface SnoopSrc {
  file: string;
  /** 1-based line, as in `data-snoop-src`. */
  line: number;
  /** 1-based column of the `<` that opens the element. */
  col: number;
}

/** Split a `data-snoop-src` value. The file part may itself contain colons. */
export function parseSnoopSrc(value: string): SnoopSrc | null {
  const match = /^(.+):(\d+):(\d+)$/.exec(value);
  if (!match) {
    return null;
  }
  const line = Number(match[2]);
  const col = Number(match[3]);
  if (!match[1] || line < 1 || col < 1) {
    return null;
  }
  return { file: match[1], line, col };
}

export function extensionOf(file: string): string {
  const match = /\.[a-z]+$/i.exec(file);
  return match ? match[0].toLowerCase() : '.tsx';
}

/**
 * Parse a file for editing with the plugin set the tagging transform used.
 * Unlike tagging, recoverable syntax errors are not tolerated: Snoop never
 * writes into a file it could not parse cleanly. Throws on any syntax error.
 */
export function parseForEdit(source: string, file: string): File {
  return parseSource(source, {
    sourceType: 'module',
    allowReturnOutsideFunction: true,
    plugins: parserPlugins(extensionOf(file)),
  });
}

function collect(ast: File, matches: (node: JSXOpeningElement) => boolean): JSXOpeningElement[] {
  const found: JSXOpeningElement[] = [];
  traverse(ast, {
    JSXOpeningElement(path) {
      if (matches(path.node)) {
        found.push(path.node);
      }
    },
  });
  return found;
}

/**
 * Find the opening elements that `data-snoop-src` `line:col` points at. The
 * tagging transform writes `loc.start.line` and `loc.start.column + 1` of the
 * opening element, so the match here is on the same two numbers. The caller
 * must treat anything other than exactly one result as ambiguous.
 */
export function findOpeningElements(ast: File, line: number, col: number): JSXOpeningElement[] {
  return collect(
    ast,
    (node) => node.loc?.start.line === line && (node.loc?.start.column ?? -2) + 1 === col,
  );
}

/** Find the opening elements that start at a character offset. */
export function findOpeningElementsAt(ast: File, offset: number): JSXOpeningElement[] {
  return collect(ast, (node) => node.start === offset);
}
