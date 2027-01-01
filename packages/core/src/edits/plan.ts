import type {
  File,
  JSXAttribute,
  JSXOpeningElement,
  JSXSpreadAttribute,
  Node,
  ObjectExpression,
  ObjectProperty,
} from '@babel/types';
import { WRITE_LIMITS } from '../schema/edits.js';
import type { EditRequest, EditValue } from '../schema/edits.js';
import { createUnifiedDiff } from './diff.js';
import type { UnifiedDiff } from './diff.js';
import { sha256Hex } from './hash.js';
import {
  findOpeningElements,
  findOpeningElementsAt,
  parseForEdit,
  parseSnoopSrc,
} from './locate.js';

/**
 * The pure edit planner. Given a file's text and pending edits it decides which
 * edits are writable, computes a single `{ start, end, text }` splice per edit
 * on the original string, and returns the new text and a diff. No I/O, no
 * printer: bytes outside the spliced literals are untouched by construction.
 */

export type EditReasonCode =
  | 'not-literal'
  | 'no-literal-attribute'
  | 'target-ambiguous'
  | 'value-changed'
  | 'unsupported-kind'
  | 'invalid-value'
  | 'overlap'
  | 'file-too-large'
  | 'not-utf8'
  | 'parse-error'
  | 'splice-invalid';

/** Why a value is not a literal, for the read-only explanation in the UI. */
export type NotLiteralDetail =
  | 'call-expression'
  | 'conditional'
  | 'logical'
  | 'concatenation'
  | 'template-expression'
  | 'tagged-template'
  | 'variable'
  | 'member-expression'
  | 'boolean-attribute'
  | 'jsx-value'
  | 'spread-element'
  | 'computed-key'
  | 'method'
  | 'not-object'
  | 'other';

export interface EditWarning {
  code: 'spread-override' | 'duplicate-attribute';
  /** 1-based line of the spread or of the earlier duplicate attribute. */
  line: number;
  message: string;
}

export interface EditOutcome {
  id: string;
  status: 'writable' | 'readonly';
  /** Set when `status` is `readonly`. */
  code?: EditReasonCode;
  detail?: NotLiteralDetail;
  message?: string;
  /** 1-based line of the edited attribute or property, when it was located. */
  line?: number;
  /** The value the source holds now, when it was read. */
  current?: EditValue;
  /** True when the edit would not change any byte. */
  unchanged?: true;
  warnings: EditWarning[];
}

export interface Splice {
  start: number;
  end: number;
  text: string;
}

export interface PlanInput {
  /** The exact file text, decoded losslessly. A BOM stays in the string. */
  source: string;
  /** POSIX path relative to the project root. */
  file: string;
  edits: EditRequest[];
}

export interface PlanResult {
  /** SHA-256 of the source bytes the plan was computed from. */
  baseHash: string;
  /** One outcome per input edit, in input order. */
  outcomes: EditOutcome[];
  /** The splices that were applied, ascending by `start`. */
  splices: Splice[];
  /** Present when at least one splice was applied. */
  newSource?: string;
  newHash?: string;
  diff?: UnifiedDiff;
}

const MESSAGES = {
  'no-literal-attribute': 'No literal attribute to edit.',
  'target-ambiguous': 'Snoop cannot tell which element this is. Edit it in your editor.',
  'unsupported-kind': 'Prop overrides are preview only. Snoop does not write them to source.',
  'file-too-large': 'File is too large to edit from Snoop.',
  'not-utf8': 'This file is not valid UTF-8, so Snoop will not edit it.',
  'parse-error': 'Snoop could not parse this file, so nothing can be edited.',
  'splice-invalid': "The edit would break the file's syntax, so nothing was written.",
  overlap: 'Another edit in this plan changes the same text.',
} as const;

/** Compute the splices, new text and diff for a set of pending edits. */
export function planEdits(input: PlanInput): PlanResult {
  const baseHash = sha256Hex(input.source);
  const fail = (code: EditReasonCode, message: string): PlanResult => ({
    baseHash,
    outcomes: input.edits.map((edit) => readonly(edit.id, code, message)),
    splices: [],
  });

  if (Buffer.byteLength(input.source, 'utf8') > WRITE_LIMITS.maxFileBytes) {
    return fail('file-too-large', MESSAGES['file-too-large']);
  }

  let ast: File;
  try {
    ast = parseForEdit(input.source, input.file);
  } catch {
    return fail('parse-error', MESSAGES['parse-error']);
  }

  const resolved = input.edits.map((edit) => resolveEdit(ast, input, edit));
  const outcomes = resolved.map((item) => item.outcome);

  // Style properties added to the same object become one insertion.
  const groups = groupSplices(input.source, resolved);
  const accepted: Group[] = [];
  for (const group of groups) {
    const clash = accepted.some((other) => overlaps(other.splice, group.splice));
    if (clash) {
      for (const index of group.indexes) {
        outcomes[index] = readonly(input.edits[index]!.id, 'overlap', MESSAGES.overlap);
      }
    } else {
      accepted.push(group);
    }
  }

  const splices = accepted.map((group) => group.splice).sort((a, b) => a.start - b.start);
  if (splices.length === 0) {
    return { baseHash, outcomes, splices: [] };
  }

  let newSource = input.source;
  for (let index = splices.length - 1; index >= 0; index -= 1) {
    const splice = splices[index]!;
    newSource = newSource.slice(0, splice.start) + splice.text + newSource.slice(splice.end);
  }

  const invalid = verifySplices(input, resolved, accepted, splices, newSource);
  if (invalid) {
    const broken = new Set(accepted.flatMap((group) => group.indexes));
    return {
      baseHash,
      outcomes: outcomes.map((outcome, index) =>
        broken.has(index)
          ? readonly(outcome.id, 'splice-invalid', MESSAGES['splice-invalid'], outcome.warnings)
          : outcome,
      ),
      splices: [],
    };
  }

  return {
    baseHash,
    outcomes,
    splices,
    newSource,
    newHash: sha256Hex(newSource),
    diff: createUnifiedDiff(input.source, newSource, { file: input.file }),
  };
}

// ---------------------------------------------------------------------------
// Resolution: edit request to outcome plus a splice or an insertion.
// ---------------------------------------------------------------------------

interface Insertion {
  /** Start offset of the style object the property is added to. */
  objectStart: number;
  entry: string;
}

interface Resolved {
  outcome: EditOutcome;
  /** Offset of the element's `<`, used to re-find it after splicing. */
  elementStart?: number;
  splice?: Splice;
  insertion?: Insertion;
  /** What a re-read of the edited literal must return after the splice. */
  expected?: string | number;
  kind?: 'className' | 'style';
  name?: string;
  object?: ObjectExpression;
}

function resolveEdit(ast: File, input: PlanInput, edit: EditRequest): Resolved {
  if (edit.kind === 'prop') {
    return { outcome: readonly(edit.id, 'unsupported-kind', MESSAGES['unsupported-kind']) };
  }

  const src = parseSnoopSrc(edit.target.src);
  const ambiguous = {
    outcome: readonly(edit.id, 'target-ambiguous', MESSAGES['target-ambiguous']),
  };
  if (!src || src.file !== input.file || edit.file !== input.file) {
    return ambiguous;
  }
  const elements = findOpeningElements(ast, src.line, src.col);
  if (elements.length !== 1) {
    return ambiguous;
  }
  return resolveOnElement(elements[0]!, input.source, edit);
}

function resolveOnElement(element: JSXOpeningElement, source: string, edit: EditRequest): Resolved {
  const attributeName = edit.kind === 'className' ? 'className' : 'style';
  const { attribute, warnings } = findAttribute(element, attributeName);
  const elementStart = element.start ?? 0;

  if (!attribute) {
    return {
      outcome: readonly(
        edit.id,
        'no-literal-attribute',
        MESSAGES['no-literal-attribute'],
        warnings,
      ),
    };
  }

  const resolved =
    edit.kind === 'className'
      ? resolveClassName(attribute, source, edit)
      : resolveStyle(attribute, source, edit);
  resolved.outcome.warnings = warnings;
  resolved.elementStart = elementStart;
  resolved.kind = edit.kind as 'className' | 'style';
  resolved.name = edit.name;
  return resolved;
}

function findAttribute(
  element: JSXOpeningElement,
  name: string,
): { attribute: JSXAttribute | null; warnings: EditWarning[] } {
  const matching = element.attributes.filter(
    (attribute): attribute is JSXAttribute =>
      attribute.type === 'JSXAttribute' &&
      attribute.name.type === 'JSXIdentifier' &&
      attribute.name.name === name,
  );
  const last = matching[matching.length - 1] ?? null;
  const warnings: EditWarning[] = [];
  if (!last) {
    return { attribute: null, warnings };
  }

  for (const earlier of matching.slice(0, -1)) {
    const line = earlier.loc?.start.line ?? 0;
    warnings.push({
      code: 'duplicate-attribute',
      line,
      message: `${name} is set again on line ${line}. Only the last one is edited.`,
    });
  }

  const spread = element.attributes.find(
    (attribute): attribute is JSXSpreadAttribute =>
      attribute.type === 'JSXSpreadAttribute' && (attribute.start ?? 0) > (last.start ?? 0),
  );
  if (spread) {
    const line = spread.loc?.start.line ?? 0;
    warnings.push({
      code: 'spread-override',
      line,
      message: `A spread on line ${line} can override this value.`,
    });
  }
  return { attribute: last, warnings };
}

// -- className --------------------------------------------------------------

function resolveClassName(attribute: JSXAttribute, source: string, edit: EditRequest): Resolved {
  const line = attribute.loc?.start.line;
  const value = attribute.value;

  if (value === null || value === undefined) {
    return notLiteral(edit, 'boolean-attribute', 'This attribute has no value.', line);
  }
  if (typeof edit.to !== 'string') {
    return {
      outcome: readonly(edit.id, 'invalid-value', 'A class name must be a string.', [], line),
    };
  }

  let quote: string;
  let current: string;
  let innerStart: number;
  let innerEnd: number;
  let kind: 'jsx-string' | 'js-string' | 'template';

  if (value.type === 'StringLiteral') {
    kind = 'jsx-string';
    quote = source.charAt(value.start ?? 0);
    current = value.value;
    innerStart = (value.start ?? 0) + 1;
    innerEnd = (value.end ?? 0) - 1;
  } else if (value.type === 'JSXExpressionContainer') {
    const expression = value.expression;
    if (expression.type === 'StringLiteral') {
      kind = 'js-string';
      quote = source.charAt(expression.start ?? 0);
      current = expression.value;
      innerStart = (expression.start ?? 0) + 1;
      innerEnd = (expression.end ?? 0) - 1;
    } else if (expression.type === 'TemplateLiteral' && expression.expressions.length === 0) {
      kind = 'template';
      quote = '`';
      current = expression.quasis[0]?.value.cooked ?? '';
      innerStart = (expression.start ?? 0) + 1;
      innerEnd = (expression.end ?? 0) - 1;
    } else {
      const { detail, snippet } = describeDynamic(expression, source);
      return notLiteral(edit, detail, snippet, line);
    }
  } else {
    return notLiteral(edit, 'jsx-value', 'an element', line);
  }

  const outcome: EditOutcome = { id: edit.id, status: 'writable', line, current, warnings: [] };
  if (edit.from !== null && String(edit.from) !== current) {
    return { outcome: valueChanged(edit, line, current) };
  }
  if (edit.to === current) {
    outcome.unchanged = true;
    return { outcome, expected: current };
  }

  let splice: Splice;
  if (kind === 'jsx-string') {
    const encoded = encodeJsxString(edit.to, quote);
    splice = encoded.switchQuote
      ? { start: innerStart - 1, end: innerEnd + 1, text: encoded.text }
      : { start: innerStart, end: innerEnd, text: encoded.text };
  } else {
    splice = { start: innerStart, end: innerEnd, text: escapeJs(edit.to, quote) };
  }
  return { outcome, splice, expected: edit.to };
}

/**
 * JSX attribute strings have no backslash escapes, but they decode HTML
 * entities. A quote inside the value switches the delimiter when the other
 * quote is free, and is written as an entity otherwise.
 */
function encodeJsxString(value: string, quote: string): { text: string; switchQuote: boolean } {
  const encodeAmp = (text: string) =>
    text.replace(/&(?=(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;');
  const other = quote === '"' ? "'" : '"';
  if (!value.includes(quote)) {
    return { text: encodeAmp(value), switchQuote: false };
  }
  if (!value.includes(other)) {
    return { text: `${other}${encodeAmp(value)}${other}`, switchQuote: true };
  }
  const entity = quote === '"' ? '&quot;' : '&apos;';
  return { text: encodeAmp(value).split(quote).join(entity), switchQuote: false };
}

/** Escape a string for the inside of a JS string or template literal. */
function escapeJs(value: string, quote: string): string {
  let out = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value.charAt(index);
    const code = value.charCodeAt(index);
    if (char === '\\') out += '\\\\';
    else if (char === quote && quote !== '`') out += `\\${char}`;
    else if (quote === '`' && char === '`') out += '\\`';
    else if (quote === '`' && char === '$' && value.charAt(index + 1) === '{') out += '\\$';
    else if (char === '\n') out += quote === '`' ? '\n' : '\\n';
    else if (char === '\r') out += '\\r';
    else if (code === 0x2028) out += '\\u2028';
    else if (code === 0x2029) out += '\\u2029';
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += char;
  }
  return out;
}

// -- style ------------------------------------------------------------------

function resolveStyle(attribute: JSXAttribute, source: string, edit: EditRequest): Resolved {
  const line = attribute.loc?.start.line;
  const value = attribute.value;

  if (value === null || value === undefined) {
    return notLiteral(edit, 'boolean-attribute', 'This attribute has no value.', line);
  }
  if (value.type !== 'JSXExpressionContainer') {
    return notLiteral(edit, 'other', 'a string', line);
  }
  const object = value.expression;
  if (object.type !== 'ObjectExpression') {
    const { detail, snippet } = describeDynamic(object, source);
    return notLiteral(edit, object.type === 'Identifier' ? 'variable' : detail, snippet, line);
  }

  for (const member of object.properties) {
    if (member.type === 'SpreadElement') {
      return notLiteral(edit, 'spread-element', '...spread', line);
    }
    if (member.type === 'ObjectMethod') {
      return notLiteral(edit, 'method', 'a method', line);
    }
    if (member.computed) {
      return notLiteral(edit, 'computed-key', 'a computed key', line);
    }
  }

  if (typeof edit.to === 'boolean' || (typeof edit.to === 'number' && !Number.isFinite(edit.to))) {
    return {
      outcome: readonly(
        edit.id,
        'invalid-value',
        'A style value must be a string or a finite number.',
        [],
        line,
      ),
    };
  }

  const properties = object.properties.filter(
    (member): member is ObjectProperty => member.type === 'ObjectProperty',
  );
  const target = [...properties]
    .reverse()
    .find((member) => sameStyleKey(keyName(member), edit.name));

  if (!target) {
    if (edit.from !== null) {
      return { outcome: valueChanged(edit, line, undefined) };
    }
    const quote = preferredQuote(properties, source);
    const entry = `${formatKey(edit.name, quote)}: ${formatStyleValue(edit.to, quote)}`;
    return {
      outcome: { id: edit.id, status: 'writable', line, warnings: [] },
      insertion: { objectStart: object.start ?? 0, entry },
      expected: edit.to,
      object,
    };
  }

  const literal = readStyleLiteral(target.value, source);
  if (!literal) {
    const { detail, snippet } = describeDynamic(target.value, source);
    return notLiteral(
      edit,
      target.shorthand ? 'variable' : detail,
      snippet,
      target.loc?.start.line ?? line,
    );
  }

  const propLine = target.loc?.start.line ?? line;
  const outcome: EditOutcome = {
    id: edit.id,
    status: 'writable',
    line: propLine,
    current: literal.value,
    warnings: [],
  };
  if (edit.from !== null && String(edit.from) !== String(literal.value)) {
    return { outcome: valueChanged(edit, propLine, literal.value) };
  }
  if (edit.to === literal.value) {
    outcome.unchanged = true;
    return { outcome, expected: literal.value };
  }

  const quote = literal.quote ?? preferredQuote(properties, source);
  return {
    outcome,
    splice: { start: literal.start, end: literal.end, text: formatStyleValue(edit.to, quote) },
    expected: edit.to,
  };
}

interface StyleLiteral {
  value: string | number;
  start: number;
  end: number;
  quote?: string;
}

function readStyleLiteral(node: Node, source: string): StyleLiteral | null {
  const start = node.start ?? 0;
  const end = node.end ?? 0;
  if (node.type === 'StringLiteral') {
    return { value: node.value, start, end, quote: source.charAt(start) };
  }
  if (node.type === 'NumericLiteral') {
    return { value: node.value, start, end };
  }
  if (
    node.type === 'UnaryExpression' &&
    node.operator === '-' &&
    node.argument.type === 'NumericLiteral'
  ) {
    return { value: -node.argument.value, start, end };
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return { value: node.quasis[0]?.value.cooked ?? '', start, end, quote: '`' };
  }
  return null;
}

/** `'background-color'` and `backgroundColor` name the same CSS property. */
function sameStyleKey(existing: string | null, name: string): boolean {
  if (existing === null) return false;
  if (existing === name) return true;
  return camelCaseKey(existing) === camelCaseKey(name);
}

function camelCaseKey(key: string): string {
  if (key.startsWith('--')) return key;
  return key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function keyName(property: ObjectProperty): string | null {
  const key = property.key;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'StringLiteral') return key.value;
  return null;
}

/** Reuse the quote style of the first string already in the object. */
function preferredQuote(properties: ObjectProperty[], source: string): string {
  for (const property of properties) {
    for (const node of [property.value, property.key]) {
      if (node.type === 'StringLiteral') {
        const char = source.charAt(node.start ?? 0);
        if (char === '"' || char === "'") return char;
      }
    }
  }
  return "'";
}

function formatKey(name: string, quote: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : `${quote}${escapeJs(name, quote)}${quote}`;
}

function formatStyleValue(value: string | number | boolean, quote: string): string {
  if (typeof value === 'number') return String(value);
  const mark = quote === '`' ? "'" : quote;
  return `${mark}${escapeJs(String(value), mark)}${mark}`;
}

// -- shared helpers ---------------------------------------------------------

function describeDynamic(
  node: Node,
  source: string,
): { detail: NotLiteralDetail; snippet: string } {
  const text = (target: Node) => source.slice(target.start ?? 0, target.end ?? 0);
  const clip = (value: string) => {
    const flat = value.replace(/\s+/g, ' ');
    return flat.length > 40 ? `${flat.slice(0, 37)}...` : flat;
  };
  switch (node.type) {
    case 'CallExpression':
    case 'OptionalCallExpression':
      return { detail: 'call-expression', snippet: `${clip(text(node.callee))}(...)` };
    case 'ConditionalExpression':
      return { detail: 'conditional', snippet: clip(text(node)) };
    case 'LogicalExpression':
      return { detail: 'logical', snippet: clip(text(node)) };
    case 'BinaryExpression':
      return { detail: 'concatenation', snippet: clip(text(node)) };
    case 'TemplateLiteral':
      return { detail: 'template-expression', snippet: clip(text(node)) };
    case 'TaggedTemplateExpression':
      return { detail: 'tagged-template', snippet: clip(text(node)) };
    case 'Identifier':
      return { detail: 'variable', snippet: node.name };
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return { detail: 'member-expression', snippet: clip(text(node)) };
    default:
      return { detail: 'other', snippet: clip(text(node)) };
  }
}

function notLiteral(
  edit: EditRequest,
  detail: NotLiteralDetail,
  snippet: string,
  line?: number,
): Resolved {
  const what = detail === 'tagged-template' ? 'CSS-in-JS' : 'computed in code';
  return {
    outcome: {
      id: edit.id,
      status: 'readonly',
      code: 'not-literal',
      detail,
      message: `This value is ${what} (\`${snippet}\`), so Snoop will not change it.`,
      ...(line === undefined ? {} : { line }),
      warnings: [],
    },
  };
}

function valueChanged(
  edit: EditRequest,
  line: number | undefined,
  current: EditValue | undefined,
): EditOutcome {
  return {
    id: edit.id,
    status: 'readonly',
    code: 'value-changed',
    message: `The value in the file is no longer \`${String(edit.from)}\`. Refresh the diff.`,
    ...(line === undefined ? {} : { line }),
    ...(current === undefined ? {} : { current }),
    warnings: [],
  };
}

function readonly(
  id: string,
  code: EditReasonCode,
  message: string,
  warnings: EditWarning[] = [],
  line?: number,
): EditOutcome {
  return {
    id,
    status: 'readonly',
    code,
    message,
    ...(line === undefined ? {} : { line }),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Grouping, overlap and verification.
// ---------------------------------------------------------------------------

interface Group {
  /** Input indexes of the edits this splice carries. */
  indexes: number[];
  splice: Splice;
}

function groupSplices(source: string, resolved: Resolved[]): Group[] {
  const groups: Group[] = [];
  const byObject = new Map<
    number,
    { indexes: number[]; entries: string[]; object: ObjectExpression }
  >();

  resolved.forEach((item, index) => {
    if (item.outcome.status !== 'writable' || item.outcome.unchanged) {
      return;
    }
    if (item.splice) {
      groups.push({ indexes: [index], splice: item.splice });
    } else if (item.insertion && item.object) {
      const existing = byObject.get(item.insertion.objectStart);
      if (existing) {
        existing.indexes.push(index);
        existing.entries.push(item.insertion.entry);
      } else {
        byObject.set(item.insertion.objectStart, {
          indexes: [index],
          entries: [item.insertion.entry],
          object: item.object,
        });
      }
    }
  });

  for (const { indexes, entries, object } of byObject.values()) {
    groups.push({ indexes, splice: insertionSplice(source, object, entries) });
  }
  return groups.sort((a, b) => a.indexes[0]! - b.indexes[0]!);
}

/** Where and how to add properties to an existing static style object. */
function insertionSplice(source: string, object: ObjectExpression, entries: string[]): Splice {
  const start = object.start ?? 0;
  const end = object.end ?? 0;
  const last = object.properties[object.properties.length - 1];

  if (!last) {
    const closeSpace = /\s/.test(source.charAt(end - 2)) && end - 2 > start;
    const text = ` ${entries.join(', ')}${closeSpace ? '' : ' '}`;
    return { start: start + 1, end: start + 1, text };
  }

  const multiline = (last.loc?.start.line ?? 0) > (object.loc?.start.line ?? 0);
  if (!multiline) {
    return {
      start: last.end ?? 0,
      end: last.end ?? 0,
      text: entries.map((e) => `, ${e}`).join(''),
    };
  }

  const lineStart = source.lastIndexOf('\n', (last.start ?? 0) - 1) + 1;
  const before = source.slice(lineStart, last.start ?? 0);
  const indent = /^[ \t]*$/.test(before) ? before : ' ';
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  return {
    start: last.end ?? 0,
    end: last.end ?? 0,
    text: entries.map((entry) => `,${eol}${indent}${entry}`).join(''),
  };
}

function overlaps(a: Splice, b: Splice): boolean {
  if (a.start === b.start && a.end === a.start && b.end === b.start) {
    return true;
  }
  return a.start < b.end && b.start < a.end;
}

/**
 * Safety net: re-parse the result and read every edited literal back. Returns
 * true when the new text does not parse or any literal does not read back as
 * the requested value.
 */
function verifySplices(
  input: PlanInput,
  resolved: Resolved[],
  accepted: Group[],
  splices: Splice[],
  newSource: string,
): boolean {
  let ast: File;
  try {
    ast = parseForEdit(newSource, input.file);
  } catch {
    return true;
  }

  for (const group of accepted) {
    for (const index of group.indexes) {
      const item = resolved[index]!;
      const edit = input.edits[index]!;
      if (item.elementStart === undefined || item.expected === undefined || !item.kind) {
        return true;
      }
      const shift = splices
        .filter((splice) => splice.start < item.elementStart!)
        .reduce((sum, splice) => sum + splice.text.length - (splice.end - splice.start), 0);
      const elements = findOpeningElementsAt(ast, item.elementStart + shift);
      if (elements.length !== 1) {
        return true;
      }
      const reread = resolveOnElement(elements[0]!, newSource, {
        ...edit,
        from: null,
        to: item.expected,
      });
      // `current` is only set for literals, so a changed node kind fails here.
      if (reread.outcome.status !== 'writable' || reread.outcome.current !== item.expected) {
        return true;
      }
    }
  }
  return false;
}
