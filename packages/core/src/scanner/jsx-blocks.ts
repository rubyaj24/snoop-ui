import { createHash } from 'node:crypto';
import traverseModule from '@babel/traverse';
import type { NodePath } from '@babel/traverse';
import type { File, JSXElement, JSXFragment, Node } from '@babel/types';
import type { SourceRange } from '../schema/index.js';
import type { ComponentAnalysis, JsxBlock } from './types.js';

const traverse =
  typeof traverseModule === 'function'
    ? traverseModule
    : (traverseModule as unknown as { default: typeof traverseModule }).default;

/** Smaller blocks are never worth extracting, so they are not recorded. */
export const MIN_RECORDED_NODES = 4;

const TEXT_ATTRIBUTES = new Set(['alt', 'title', 'placeholder', 'aria-label']);
const HEADING = /^h[1-6]$/;
const IGNORED_FILE = /\.(?:test|spec|stories)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$/;
const SKIPPED_KEYS = new Set(['loc', 'start', 'end', 'range', 'extra', 'type']);

interface Measure {
  nodes: number;
  depth: number;
  text: number;
  usages: number;
  hash: string;
  heading?: string;
}

interface RawBlock extends Omit<Measure, 'hash'> {
  hash: string;
  node: JSXElement | JSXFragment;
  root: boolean;
  mapRoot: boolean;
  inLoop: boolean;
}

type JsxNode = JSXElement | JSXFragment;

/**
 * Record the structure of every JSX block of at least `MIN_RECORDED_NODES`.
 * The structural hash ignores text, attribute values, and expressions, so two
 * blocks that differ only in copy or props hash equal.
 */
export function collectJsxBlocks(
  ast: File,
  file: string,
  components: ComponentAnalysis[],
): JsxBlock[] {
  if (IGNORED_FILE.test(file)) {
    return [];
  }

  const raw: RawBlock[] = [];

  traverse(ast, {
    JSXElement(path) {
      recordRoot(path, raw);
      path.skip();
    },
    JSXFragment(path) {
      recordRoot(path, raw);
      path.skip();
    },
  });

  const enclosing = (start: number, end: number): ComponentAnalysis | undefined =>
    components
      .filter((component) => component.start <= start && end <= component.end)
      .sort((a, b) => a.end - a.start - (b.end - b.start))[0];

  const rootTotals = new Map<string, number>();
  for (const block of raw) {
    if (!block.root) continue;
    const key = enclosing(block.node.start ?? 0, block.node.end ?? 0)?.name ?? '';
    rootTotals.set(key, (rootTotals.get(key) ?? 0) + block.nodes);
  }

  const blocks: JsxBlock[] = [];
  for (const block of raw) {
    const range = rangeOf(block.node);
    const start = block.node.start ?? 0;
    const end = block.node.end ?? 0;
    if (!range || block.nodes < MIN_RECORDED_NODES) continue;

    const component = enclosing(start, end);
    blocks.push({
      range,
      start,
      end,
      nodes: block.nodes,
      depth: block.depth,
      hash: block.hash,
      textNodes: block.text,
      componentUsages: block.usages,
      root: block.root,
      mapRoot: block.mapRoot,
      inLoop: block.inLoop,
      component: component?.name ?? null,
      componentNodes: rootTotals.get(component?.name ?? '') ?? block.nodes,
      ...(block.heading ? { heading: block.heading } : {}),
    });
  }

  return blocks.sort((a, b) => a.start - b.start || b.end - a.end);
}

function recordRoot(path: NodePath<JsxNode>, out: RawBlock[]): void {
  const fn = path.getFunctionParent();
  const inLoop = fn !== null && isMapCallback(fn.node, fn.parent);
  const mapRoot =
    inLoop &&
    fn !== null &&
    (path.parent === (fn.node as { body?: Node }).body ||
      (path.parent.type === 'ReturnStatement' && path.parentPath?.parentPath?.parent === fn.node));

  measureJsx(path.node, { mapRoot, inLoop, root: true }, out);
}

interface Flags {
  mapRoot: boolean;
  inLoop: boolean;
  root: boolean;
}

function measureJsx(node: JsxNode, flags: Flags, out: RawBlock[]): Measure {
  const children: string[] = [];
  const attributes: string[] = [];
  let nodes = 1;
  let depth = 0;
  let text = 0;
  let usages = 0;
  let heading: string | undefined;
  let ownText: string | undefined;
  let name = '';

  const absorb = (measure: Measure) => {
    nodes += measure.nodes;
    depth = Math.max(depth, measure.depth);
    text += measure.text;
    usages += measure.usages;
    heading ??= measure.heading;
  };
  const nested = (expression: Node | null | undefined, mapRoot: boolean): string => {
    const found = walkExpression(expression, mapRoot, flags.inLoop, out);
    found.forEach(absorb);
    return found.map((measure) => measure.hash).join('');
  };

  if (node.type === 'JSXElement') {
    name = jsxName(node.openingElement.name);
    if (isComponentName(node.openingElement.name)) usages += 1;

    for (const attribute of node.openingElement.attributes) {
      if (attribute.type === 'JSXSpreadAttribute') {
        attributes.push(`...{${nested(attribute.argument, false)}}`);
        continue;
      }

      const attributeName = jsxName(attribute.name);
      const value = attribute.value;
      let suffix = '';
      if (value?.type === 'StringLiteral' && TEXT_ATTRIBUTES.has(attributeName)) {
        if (value.value.trim()) text += 1;
      } else if (value?.type === 'JSXExpressionContainer') {
        suffix = `{${nested(value.expression, false)}}`;
      } else if (value && (value.type === 'JSXElement' || value.type === 'JSXFragment')) {
        suffix = `{${nested(value, false)}}`;
      }
      attributes.push(attributeName + suffix);
    }
    attributes.sort();
  }

  for (const child of node.children) {
    if (child.type === 'JSXText') {
      const value = child.value.replace(/\s+/g, ' ').trim();
      if (value) {
        text += 1;
        children.push('#');
        ownText ??= value;
      }
    } else if (child.type === 'JSXElement' || child.type === 'JSXFragment') {
      children.push(nested(child, false));
    } else if (child.type === 'JSXSpreadChild') {
      nodes += 1;
      children.push('{...}');
    } else if (child.expression.type !== 'JSXEmptyExpression') {
      nodes += 1;
      if (child.expression.type === 'StringLiteral' && child.expression.value.trim()) {
        text += 1;
        children.push('#');
      } else {
        children.push(`{${nested(child.expression, false)}}`);
      }
    }
  }

  if (HEADING.test(name) && ownText) {
    heading = ownText.length > 40 ? ownText.slice(0, 40).trim() : ownText;
  }

  const hash = createHash('sha256')
    .update(`<${name}|${attributes.join(',')}>(${children.join('')})`)
    .digest('hex')
    .slice(0, 16);
  const measure: Measure = {
    nodes,
    depth: depth + 1,
    text,
    usages,
    hash,
    ...(heading ? { heading } : {}),
  };

  out.push({ ...measure, node, ...flags });
  return measure;
}

/** Find JSX reachable from an expression without descending into found JSX. */
function walkExpression(
  node: Node | null | undefined,
  mapRoot: boolean,
  inLoop: boolean,
  out: RawBlock[],
): Measure[] {
  if (!node) return [];

  if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
    return [measureJsx(node, { mapRoot, inLoop, root: false }, out)];
  }

  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    node.callee.property.type === 'Identifier' &&
    (node.callee.property.name === 'map' || node.callee.property.name === 'flatMap')
  ) {
    const results = walkExpression(node.callee.object, false, inLoop, out);
    for (const argument of node.arguments) {
      if (argument.type === 'ArrowFunctionExpression' || argument.type === 'FunctionExpression') {
        results.push(...walkExpression(argument.body, true, true, out));
      } else {
        results.push(...walkExpression(argument, false, inLoop, out));
      }
    }
    return results;
  }

  const passesFlag =
    node.type === 'ConditionalExpression' ||
    node.type === 'LogicalExpression' ||
    node.type === 'ReturnStatement' ||
    node.type === 'BlockStatement' ||
    node.type === 'ParenthesizedExpression' ||
    node.type === 'TSAsExpression' ||
    node.type === 'TSNonNullExpression';

  const results: Measure[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (SKIPPED_KEYS.has(key) || value === null || typeof value !== 'object') continue;
    const keepFlag =
      passesFlag && key !== 'test' && !(node.type === 'LogicalExpression' && key === 'left');
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) {
        results.push(...walkExpression(child, keepFlag && mapRoot, inLoop, out));
      }
    }
  }
  return results;
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';
}

function isMapCallback(fn: Node, parent: Node): boolean {
  return (
    (fn.type === 'ArrowFunctionExpression' || fn.type === 'FunctionExpression') &&
    parent.type === 'CallExpression' &&
    parent.arguments.includes(fn) &&
    parent.callee.type === 'MemberExpression' &&
    !parent.callee.computed &&
    parent.callee.property.type === 'Identifier' &&
    (parent.callee.property.name === 'map' || parent.callee.property.name === 'flatMap')
  );
}

function jsxName(name: Node): string {
  switch (name.type) {
    case 'JSXIdentifier':
      return name.name;
    case 'JSXNamespacedName':
      return `${name.namespace.name}:${name.name.name}`;
    case 'JSXMemberExpression':
      return `${jsxName(name.object)}.${name.property.name}`;
    default:
      return '';
  }
}

function isComponentName(name: Node): boolean {
  if (name.type === 'JSXMemberExpression') return true;
  return name.type === 'JSXIdentifier' && /^[A-Z]/.test(name.name);
}

function rangeOf(node: Node): SourceRange | undefined {
  if (!node.loc) return undefined;
  return {
    start: { line: node.loc.start.line, col: node.loc.start.column + 1 },
    end: { line: node.loc.end.line, col: node.loc.end.column + 1 },
  };
}
