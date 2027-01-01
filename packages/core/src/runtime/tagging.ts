import { parse as parseSource } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import traverseModule from '@babel/traverse';
import type { JSXOpeningElement } from '@babel/types';

/**
 * `@babel/traverse` ships CommonJS. Depending on how a bundler handles the
 * interop, the default import is either the traverse function itself or a
 * module object with a `default` property.
 */
const traverse =
  typeof traverseModule === 'function'
    ? traverseModule
    : (traverseModule as unknown as { default: typeof traverseModule }).default;

export const SNOOP_SRC_ATTRIBUTE = 'data-snoop-src';

const TAGGABLE_EXTENSIONS = new Set(['.jsx', '.tsx', '.mjs', '.js', '.mts', '.ts', '.cts', '.cjs']);

export interface TagSourceOptions {
  /** Project-relative POSIX path used in the attribute value. */
  file: string;
  /** File extension, used to pick parser plugins. Defaults to `.tsx`. */
  extension?: string;
}

export interface TaggedElement {
  /** `file:line:col` value written into the attribute. */
  src: string;
  file: string;
  line: number;
  col: number;
  /** Lower-case tag name of the tagged element. */
  tag: string;
}

export interface TagSourceResult {
  code: string;
  tags: TaggedElement[];
}

interface Insertion {
  offset: number;
  text: string;
}

/**
 * Add `data-snoop-src="file:line:col"` to every intrinsic JSX element.
 *
 * The transform edits the original source text instead of regenerating it, so
 * formatting, comments, and source maps stay intact. React components are not
 * tagged: only host elements can carry a DOM attribute, and tagging a
 * component would leak an unknown prop into the component's API.
 */
export function tagSource(code: string, options: TagSourceOptions): TagSourceResult {
  const file = options.file;
  const extension = options.extension ?? '.tsx';

  let ast;
  try {
    ast = parseSource(code, {
      sourceType: 'module',
      allowReturnOutsideFunction: true,
      errorRecovery: true,
      plugins: parserPlugins(extension),
    });
  } catch {
    // A file that does not parse is left untouched. The dev server must keep
    // working even when Snoop cannot read a module.
    return { code, tags: [] };
  }

  const insertions: Insertion[] = [];
  const tags: TaggedElement[] = [];

  traverse(ast, {
    JSXOpeningElement(path) {
      const node = path.node as JSXOpeningElement;
      const name = node.name;

      if (name.type !== 'JSXIdentifier' || !isIntrinsicName(name.name)) {
        return;
      }

      if (hasSourceAttribute(node)) {
        return;
      }

      const line = node.loc?.start.line ?? 0;
      const col = (node.loc?.start.column ?? 0) + 1;

      if (line === 0) {
        return;
      }

      const src = `${file}:${line}:${col}`;
      const offset = name.end;

      if (offset === null || offset === undefined) {
        return;
      }

      insertions.push({
        offset,
        text: ` ${SNOOP_SRC_ATTRIBUTE}="${escapeAttribute(src)}"`,
      });
      tags.push({ src, file, line, col, tag: name.name });
    },
  });

  if (insertions.length === 0) {
    return { code, tags };
  }

  let output = code;

  for (const insertion of insertions.sort((a, b) => b.offset - a.offset)) {
    output = `${output.slice(0, insertion.offset)}${insertion.text}${output.slice(insertion.offset)}`;
  }

  return { code: output, tags };
}

/** Only JSX-bearing source files can contain elements to tag. */
export function shouldTagFile(file: string): boolean {
  const match = /\.[a-z]+$/i.exec(file);
  return match ? TAGGABLE_EXTENSIONS.has(match[0].toLowerCase()) : false;
}

function isIntrinsicName(name: string): boolean {
  const first = name.charAt(0);
  return first === first.toLowerCase() && first !== first.toUpperCase();
}

function hasSourceAttribute(node: JSXOpeningElement): boolean {
  return node.attributes.some(
    (attribute) =>
      attribute.type === 'JSXAttribute' &&
      attribute.name.type === 'JSXIdentifier' &&
      attribute.name.name === SNOOP_SRC_ATTRIBUTE,
  );
}

function escapeAttribute(value: string): string {
  // Escape the two characters that are not allowed inside a double-quoted HTML
  // attribute. The unicode escapes keep the entity text obvious in source.
  return value.replace(/&/g, '\u0026amp;').replace(/"/g, '\u0026quot;');
}

/**
 * Parser plugins for a source extension. Exported so the edit planner parses a
 * file exactly the way the tagging transform did, which keeps `data-snoop-src`
 * line and column values valid as edit targets.
 */
export function parserPlugins(extension: string): ParserPlugin[] {
  const plugins: ParserPlugin[] = ['decorators-legacy', 'importAttributes'];

  if (extension === '.ts' || extension === '.mts' || extension === '.cts') {
    // TypeScript files cannot contain JSX, and enabling the JSX plugin would
    // break generic arrow functions such as `<T>(value) => value`.
    plugins.push('typescript');
    return plugins;
  }

  plugins.push('jsx');

  if (extension === '.tsx') {
    plugins.push('typescript');
  }

  return plugins;
}
