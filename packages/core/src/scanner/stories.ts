import { parse as parseSource } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import type {
  ArrowFunctionExpression,
  FunctionDeclaration,
  FunctionExpression,
  Node,
  ObjectExpression,
  ObjectProperty,
  Statement,
} from '@babel/types';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { posix, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { glob } from 'tinyglobby';
import type { ComponentNode } from '../schema/manifest.js';
import type { Story, StoryFile, StoryLimitation } from '../schema/stories.js';
import { ALWAYS_IGNORED } from '../utils/globs.js';
import { sanitizeMessage } from '../utils/paths.js';
import type { ImportBinding, ReExport, StoryFileAnalysis } from './types.js';

/**
 * Static Storybook reading. Nothing here runs project code: `.storybook/main.*`
 * and story files are parsed with Babel and only literal values are kept.
 */

const STORY_EXTENSION = /\.[cm]?[jt]sx?$/;
const CONFIG_NAMES = [
  'main.ts',
  'main.js',
  'main.mjs',
  'main.cjs',
  'main.mts',
  'main.cts',
] as const;
const DEFAULT_STORY_GLOBS = ['**/*.stories.{js,jsx,ts,tsx}', '**/*.story.{js,jsx,ts,tsx}'];
const DEFAULT_DIRECTORY_FILES = '**/*.@(mdx|stories.@(js|jsx|ts|tsx))';
const STORY_IGNORED = [...ALWAYS_IGNORED, '**/.next/**', '**/storybook-static/**'];

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

const NOT_LITERAL = Symbol('not-literal');

function plugins(file: string): ParserPlugin[] {
  const result: ParserPlugin[] = ['jsx', 'decorators-legacy', 'importAttributes'];
  if (!/\.[cm]?js$|\.jsx$/.test(file)) result.push('typescript');
  return result;
}

function parseModule(source: string, file: string) {
  return parseSource(source, {
    sourceType: 'unambiguous',
    plugins: plugins(file),
    attachComment: false,
    errorRecovery: false,
  });
}

/** Strip `as`, `satisfies`, `!` and parentheses so `{...} satisfies Meta<T>` reads as the object. */
function unwrap(node: Node | null | undefined): Node | null | undefined {
  let current = node;
  while (
    current &&
    (current.type === 'TSAsExpression' ||
      current.type === 'TSSatisfiesExpression' ||
      current.type === 'TSNonNullExpression' ||
      current.type === 'TSTypeAssertion' ||
      current.type === 'ParenthesizedExpression')
  ) {
    current = current.expression;
  }
  return current;
}

function propertyKey(property: ObjectProperty | { key: Node; computed?: boolean }): string | null {
  if (property.computed) return null;
  const key = property.key;
  if (key.type === 'Identifier') return key.name;
  if (key.type === 'StringLiteral') return key.value;
  if (key.type === 'NumericLiteral') return String(key.value);
  return null;
}

/** The JSON value of a literal expression, or `NOT_LITERAL`. */
function literalValue(input: Node | null | undefined): JsonValue | typeof NOT_LITERAL {
  const node = unwrap(input);
  if (!node) return NOT_LITERAL;
  switch (node.type) {
    case 'StringLiteral':
      return node.value;
    case 'NumericLiteral':
      return node.value;
    case 'BooleanLiteral':
      return node.value;
    case 'NullLiteral':
      return null;
    case 'TemplateLiteral':
      return node.expressions.length === 0 && node.quasis.length === 1
        ? (node.quasis[0]?.value.cooked ?? NOT_LITERAL)
        : NOT_LITERAL;
    case 'UnaryExpression': {
      const inner = unwrap(node.argument);
      if (node.operator === '-' && inner?.type === 'NumericLiteral') return -inner.value;
      if (node.operator === '+' && inner?.type === 'NumericLiteral') return inner.value;
      return NOT_LITERAL;
    }
    case 'ArrayExpression': {
      const items: JsonValue[] = [];
      for (const element of node.elements) {
        if (!element || element.type === 'SpreadElement') return NOT_LITERAL;
        const value = literalValue(element);
        if (value === NOT_LITERAL) return NOT_LITERAL;
        items.push(value);
      }
      return items;
    }
    case 'ObjectExpression': {
      const result: { [key: string]: JsonValue } = {};
      for (const property of node.properties) {
        if (property.type !== 'ObjectProperty') return NOT_LITERAL;
        const key = propertyKey(property);
        if (key === null) return NOT_LITERAL;
        // Assigning `__proto__` would change the prototype instead of adding a key.
        if (key === '__proto__') return NOT_LITERAL;
        const value = literalValue(property.value);
        if (value === NOT_LITERAL) return NOT_LITERAL;
        result[key] = value;
      }
      return result;
    }
    default:
      return NOT_LITERAL;
  }
}

interface ModuleScope {
  /** Top-level `const x = <init>` and `function f() {}` by name. */
  bindings: Map<string, Node>;
}

function collectScope(body: readonly Statement[]): ModuleScope {
  const bindings = new Map<string, Node>();
  const add = (statement: Statement) => {
    if (statement.type === 'VariableDeclaration') {
      for (const declarator of statement.declarations) {
        if (declarator.id.type === 'Identifier' && declarator.init) {
          bindings.set(declarator.id.name, declarator.init);
        }
      }
    } else if (statement.type === 'FunctionDeclaration' && statement.id) {
      bindings.set(statement.id.name, statement);
    }
  };
  for (const statement of body) {
    if (
      (statement.type === 'ExportNamedDeclaration' ||
        statement.type === 'ExportDefaultDeclaration') &&
      statement.declaration &&
      statement.declaration.type !== 'TSInterfaceDeclaration'
    ) {
      add(statement.declaration as Statement);
    } else {
      add(statement);
    }
  }
  return { bindings };
}

/** Follow identifiers to their top-level initializer, at most a few hops. */
function resolveNode(node: Node | null | undefined, scope: ModuleScope): Node | null | undefined {
  let current = unwrap(node);
  for (let hops = 0; hops < 4 && current?.type === 'Identifier'; hops += 1) {
    current = unwrap(scope.bindings.get(current.name));
  }
  return current;
}

function collectImports(body: readonly Statement[]): ImportBinding[] {
  const imports: ImportBinding[] = [];
  for (const statement of body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') continue;
    for (const specifier of statement.specifiers) {
      if (specifier.type === 'ImportDefaultSpecifier') {
        imports.push({
          source: statement.source.value,
          imported: 'default',
          local: specifier.local.name,
        });
      } else if (specifier.type === 'ImportNamespaceSpecifier') {
        imports.push({
          source: statement.source.value,
          imported: '*',
          local: specifier.local.name,
        });
      } else if (specifier.importKind !== 'type') {
        const imported =
          specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : specifier.imported.value;
        imports.push({ source: statement.source.value, imported, local: specifier.local.name });
      }
    }
  }
  return imports;
}

function startCase(name: string): string {
  const spaced = name
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function range(node: Node) {
  const loc = node.loc;
  return {
    start: { line: loc?.start.line ?? 1, col: (loc?.start.column ?? 0) + 1 },
    end: { line: loc?.end.line ?? 1, col: (loc?.end.column ?? 0) + 1 },
  };
}

interface Draft {
  name?: string;
  args: { [key: string]: JsonValue };
  skipped: Set<string>;
  limitations: StoryLimitation[];
}

function emptyDraft(): Draft {
  return { args: {}, skipped: new Set(), limitations: [] };
}

function addLimitation(draft: Draft, limitation: StoryLimitation): void {
  if (
    !draft.limitations.some(
      (entry) => entry.kind === limitation.kind && entry.reason === limitation.reason,
    )
  ) {
    draft.limitations.push(limitation);
  }
}

type FunctionNode = ArrowFunctionExpression | FunctionExpression | FunctionDeclaration;

function isFunction(node: Node | null | undefined): node is FunctionNode {
  return (
    !!node &&
    (node.type === 'ArrowFunctionExpression' ||
      node.type === 'FunctionExpression' ||
      node.type === 'FunctionDeclaration')
  );
}

/**
 * True for `(args) => <Component {...args} />`: the story renders the linked
 * component with its args and nothing else, so the canvas can reproduce it.
 */
function isDefaultRender(fn: FunctionNode, component: string | undefined): boolean {
  if (!component) return false;
  const param = fn.params[0];
  if (fn.params.length !== 1 || param?.type !== 'Identifier') return false;
  let body: Node | null | undefined = fn.body;
  if (body.type === 'BlockStatement') {
    if (body.body.length !== 1 || body.body[0]?.type !== 'ReturnStatement') return false;
    body = body.body[0].argument;
  }
  body = unwrap(body);
  if (body?.type !== 'JSXElement') return false;
  const name = body.openingElement.name;
  if (name.type !== 'JSXIdentifier' || name.name !== component) return false;
  const attributes = body.openingElement.attributes;
  const [only] = attributes;
  if (attributes.length !== 1 || only?.type !== 'JSXSpreadAttribute') return false;
  const spread = unwrap(only.argument);
  if (spread?.type !== 'Identifier' || spread.name !== param.name) return false;
  return body.children.every((child) => child.type === 'JSXText' && child.value.trim() === '');
}

interface AnalysisContext {
  scope: ModuleScope;
  component: string | undefined;
  /** Stories analyzed so far, for `{...Primary}` and `...Primary.args`. */
  drafts: Map<string, Draft>;
  /** Per-file notes for the scan's warnings, in the order found. */
  warnings: string[];
  /** Nodes being expanded by `applyArgs`, to stop self-referencing spreads. */
  expanding: Set<Node>;
  /** Filter regexes that timed out, so they are evaluated at most once. */
  slowFilters: Map<string, 'slow' | 'invalid'>;
  /** Resolved args per object node, so a shared spread is read once. */
  memo: Map<Node, Draft>;
  /** Property visits for the story being read, and for the whole file. */
  storyWork: number;
  fileWork: number;
  /** Set once the story or file budget is spent; cleared when the next story starts. */
  overBudget: boolean;
}

const MAX_ARGS_DEPTH = 16;
/** Property visits one story may spend resolving args. */
export const MAX_STORY_ARGS_WORK = 5000;
/** Property visits one story file may spend resolving args. */
export const MAX_FILE_ARGS_WORK = 50000;

function warn(context: AnalysisContext, message: string): void {
  if (!context.warnings.includes(message)) context.warnings.push(message);
}

const CUSTOM_KEYS: Record<string, { kind: StoryLimitation['kind']; label: string }> = {
  decorators: { kind: 'decorators', label: 'decorators' },
  loaders: { kind: 'loaders', label: 'loaders' },
  play: { kind: 'play', label: 'a play function' },
};

/** Merge the entries of an `args` object into a draft, recording non-literal ones. */
function applyArgs(
  draft: Draft,
  input: Node | null | undefined,
  context: AnalysisContext,
  depth = 0,
): void {
  const node = resolveNode(input, context.scope);
  if (node?.type !== 'ObjectExpression') {
    draft.skipped.add('...');
    return;
  }
  if (context.expanding.has(node) || depth >= MAX_ARGS_DEPTH) {
    draft.skipped.add('...');
    addLimitation(draft, {
      kind: 'unsupported',
      reason: 'The args spread themselves or nest too deeply for Snoop to read statically.',
    });
    warn(context, 'Args spread in a cycle or nest too deeply; the spread was skipped.');
    return;
  }
  if (
    context.overBudget ||
    context.storyWork >= MAX_STORY_ARGS_WORK ||
    context.fileWork >= MAX_FILE_ARGS_WORK
  ) {
    context.overBudget = true;
    draft.skipped.add('...');
    addLimitation(draft, {
      kind: 'unsupported',
      reason: 'The args are too large for Snoop to read statically.',
    });
    warn(context, 'Story args are too large to read statically; the rest was skipped.');
    return;
  }
  const known = context.memo.get(node);
  if (known) {
    mergeArgs(draft, known);
    for (const limitation of known.limitations) addLimitation(draft, limitation);
    return;
  }
  context.expanding.add(node);
  const fresh = emptyDraft();
  try {
    applyArgProperties(fresh, node, context, depth);
  } finally {
    context.expanding.delete(node);
  }
  // A result cut short by the budget is not reused.
  if (!context.overBudget) context.memo.set(node, fresh);
  mergeArgs(draft, fresh);
  for (const limitation of fresh.limitations) addLimitation(draft, limitation);
}

function applyArgProperties(
  draft: Draft,
  node: ObjectExpression,
  context: AnalysisContext,
  depth: number,
): void {
  for (const property of node.properties) {
    context.storyWork += 1;
    context.fileWork += 1;
    if (property.type === 'SpreadElement') {
      const target = unwrap(property.argument);
      if (
        target?.type === 'MemberExpression' &&
        !target.computed &&
        target.object.type === 'Identifier' &&
        target.property.type === 'Identifier' &&
        target.property.name === 'args' &&
        context.drafts.has(target.object.name)
      ) {
        const source = context.drafts.get(target.object.name) as Draft;
        mergeArgs(draft, source);
      } else if (target?.type === 'Identifier' || target?.type === 'ObjectExpression') {
        applyArgs(draft, target, context, depth + 1);
      } else {
        draft.skipped.add('...');
      }
      continue;
    }
    const key = propertyKey(property as ObjectProperty);
    if (key === null) {
      draft.skipped.add('...');
      continue;
    }
    if (key === '__proto__') {
      draft.skipped.add(key);
      addLimitation(draft, {
        kind: 'unsupported',
        reason: 'The arg "__proto__" is reserved and was not read.',
      });
      continue;
    }
    const value = property.type === 'ObjectProperty' ? literalValue(property.value) : NOT_LITERAL;
    if (value === NOT_LITERAL) {
      delete draft.args[key];
      draft.skipped.add(key);
    } else {
      draft.args[key] = value;
      draft.skipped.delete(key);
    }
  }
}

function mergeArgs(into: Draft, from: Draft): void {
  for (const [key, value] of Object.entries(from.args)) {
    into.args[key] = value;
    into.skipped.delete(key);
  }
  for (const key of from.skipped) {
    delete into.args[key];
    into.skipped.add(key);
  }
}

/** Read `args`, `name`, `render`, `decorators`, `loaders` and `play` from a story or meta object. */
function applyObject(
  draft: Draft,
  object: ObjectExpression,
  context: AnalysisContext,
  scopeLabel: 'story' | 'meta',
): void {
  for (const property of object.properties) {
    if (property.type === 'SpreadElement') {
      const target = unwrap(property.argument);
      const inherited = target?.type === 'Identifier' ? context.drafts.get(target.name) : undefined;
      if (inherited) {
        mergeArgs(draft, inherited);
        for (const limitation of inherited.limitations) addLimitation(draft, limitation);
        if (inherited.name) draft.name = inherited.name;
      } else if (target?.type === 'ObjectExpression') {
        applyObject(draft, target, context, scopeLabel);
      } else {
        addLimitation(draft, {
          kind: 'unsupported',
          reason: 'Spreads a value Snoop cannot read without running the file.',
        });
      }
      continue;
    }

    const key = propertyKey(property as ObjectProperty);
    if (key === null) {
      addLimitation(draft, { kind: 'unsupported', reason: 'Uses a computed property name.' });
      continue;
    }

    const value = property.type === 'ObjectProperty' ? property.value : null;

    if (key === 'args') {
      applyArgs(draft, value, context);
    } else if (key === 'name' || key === 'storyName') {
      const literal = literalValue(value);
      if (typeof literal === 'string' && scopeLabel === 'story') draft.name = literal;
    } else if (key === 'render') {
      const target = resolveNode(value ?? (property as { body?: Node }).body, context.scope);
      const fn = property.type === 'ObjectMethod' ? null : target;
      if (!(isFunction(fn) && isDefaultRender(fn, context.component))) {
        addLimitation(draft, {
          kind: 'render',
          reason:
            scopeLabel === 'meta'
              ? 'The meta has a custom render function, which applies to every story.'
              : 'Has a custom render function that Snoop cannot reproduce without Storybook.',
        });
      }
    } else if (CUSTOM_KEYS[key]) {
      const { kind, label } = CUSTOM_KEYS[key];
      const literal = literalValue(value);
      // An empty list changes nothing.
      if (!(Array.isArray(literal) && literal.length === 0)) {
        addLimitation(draft, {
          kind,
          reason:
            scopeLabel === 'meta'
              ? `The meta has ${label}, which apply to every story and need Storybook.`
              : `Has ${label}, which need Storybook to run.`,
        });
      }
    }
  }
}

const FILTER_TIMEOUT_MS = 50;
const FILTER_NAME_LIMIT = 256;

function filterWarningText(pattern: string, kind: 'slow' | 'invalid'): string {
  return kind === 'slow'
    ? `The story filter /${pattern}/ took too long to evaluate and was not applied.`
    : `The story filter /${pattern}/ is not a valid pattern and was not applied.`;
}

/** Test a user regex in a throwaway context with a time limit, so a catastrophic pattern cannot hang the scan. */
function safeRegexTest(
  pattern: string,
  flags: string,
  name: string,
  context: AnalysisContext,
): boolean | undefined {
  const id = `${flags}/${pattern}`;
  if (name.length > FILTER_NAME_LIMIT) {
    warn(
      context,
      `A story name is too long to test against the filter /${pattern}/; the filter was not applied.`,
    );
    return undefined;
  }
  // A pattern that already timed out is not retried for every other export or file.
  const known = context.slowFilters.get(id);
  if (known) {
    warn(context, filterWarningText(pattern, known));
    return undefined;
  }
  try {
    return runInNewContext(
      'new RegExp(pattern, flags).test(name)',
      { pattern, flags, name },
      { timeout: FILTER_TIMEOUT_MS },
    ) as boolean;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      context.slowFilters.set(id, 'slow');
      warn(context, filterWarningText(pattern, 'slow'));
    } else if ((error as { name?: unknown } | null)?.name === 'SyntaxError') {
      context.slowFilters.set(id, 'invalid');
      warn(context, filterWarningText(pattern, 'invalid'));
    }
    return undefined;
  }
}

function matchesFilter(
  name: string,
  filter: Node | null | undefined,
  context: AnalysisContext,
): boolean | undefined {
  const node = unwrap(filter);
  if (!node) return undefined;
  if (node.type === 'RegExpLiteral') {
    return safeRegexTest(node.pattern, node.flags, name, context);
  }
  const literal = literalValue(node);
  if (Array.isArray(literal) && literal.every((item) => typeof item === 'string')) {
    return literal.includes(name);
  }
  return undefined;
}

export interface AnalyzeStoryFileOptions {
  cwd: string;
  file: string;
  hash: string;
  source: string;
  /** Filters that timed out or were invalid earlier in this scan; shared so each is paid for once. */
  slowFilters?: Map<string, 'slow' | 'invalid'>;
}

export interface AnalyzeStoryFileResult {
  analysis?: StoryFileAnalysis;
  error?: { code: string; file: string; message: string };
}

/** Parse one story file into CSF meta and named stories. Never throws. */
export function analyzeStoryFile(options: AnalyzeStoryFileOptions): AnalyzeStoryFileResult {
  try {
    return analyzeStoryFileUnsafe(options);
  } catch (error) {
    return {
      error: {
        code: 'storybook/parse',
        file: options.file,
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Could not analyze the story file',
          options.cwd,
        ),
      },
    };
  }
}

function analyzeStoryFileUnsafe(options: AnalyzeStoryFileOptions): AnalyzeStoryFileResult {
  const { cwd, file, hash, source } = options;

  let body: Statement[];
  try {
    body = parseModule(source, file).program.body;
  } catch (error) {
    return {
      error: {
        code: 'storybook/parse',
        file,
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Unknown syntax error',
          cwd,
        ),
      },
    };
  }

  const scope = collectScope(body);
  const imports = collectImports(body);

  // Default export: meta object.
  let metaNode: Node | null | undefined;
  for (const statement of body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      metaNode = unwrap(statement.declaration);
    }
  }
  if (metaNode?.type === 'Identifier') metaNode = resolveNode(metaNode, scope);
  // `defineMeta({...})` and similar wrappers around a single object.
  if (
    metaNode?.type === 'CallExpression' &&
    unwrap(metaNode.arguments[0])?.type === 'ObjectExpression'
  ) {
    metaNode = unwrap(metaNode.arguments[0]);
  }
  const meta = metaNode?.type === 'ObjectExpression' ? metaNode : undefined;

  let title: string | undefined;
  let componentLocal: string | undefined;
  let argTypes: { [key: string]: JsonValue } = {};
  let includeFilter: Node | undefined;
  let excludeFilter: Node | undefined;

  for (const property of meta?.properties ?? []) {
    if (property.type !== 'ObjectProperty') continue;
    const key = propertyKey(property);
    if (key === 'title') {
      const literal = literalValue(property.value);
      if (typeof literal === 'string' && literal) title = literal;
    } else if (key === 'component') {
      const value = unwrap(property.value);
      if (value?.type === 'Identifier') {
        componentLocal = value.name;
      } else if (
        value?.type === 'MemberExpression' &&
        !value.computed &&
        value.object.type === 'Identifier' &&
        value.property.type === 'Identifier'
      ) {
        // `component: UI.Tag` through `import * as UI from '../ui'`.
        componentLocal = `${value.object.name}.${value.property.name}`;
      }
    } else if (key === 'argTypes') {
      const resolved = resolveNode(property.value, scope);
      const literal = literalValue(resolved);
      if (
        literal !== NOT_LITERAL &&
        literal &&
        typeof literal === 'object' &&
        !Array.isArray(literal)
      ) {
        argTypes = literal;
      }
    } else if (key === 'includeStories') {
      includeFilter = property.value;
    } else if (key === 'excludeStories') {
      excludeFilter = property.value;
    }
  }

  const context: AnalysisContext = {
    scope,
    component: componentLocal,
    drafts: new Map(),
    warnings: [],
    expanding: new Set(),
    slowFilters: options.slowFilters ?? new Map(),
    memo: new Map(),
    storyWork: 0,
    fileWork: 0,
    overBudget: false,
  };

  const metaDraft = emptyDraft();
  if (meta) applyObject(metaDraft, meta, context, 'meta');

  // Named exports in source order: the story candidates.
  interface Candidate {
    exportName: string;
    init: Node | null | undefined;
    node: Node;
  }
  const candidates: Candidate[] = [];
  for (const statement of body) {
    if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') continue;
    const declaration = statement.declaration;
    if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations) {
        if (declarator.id.type === 'Identifier') {
          candidates.push({
            exportName: declarator.id.name,
            init: declarator.init,
            node: declarator,
          });
        }
      }
    } else if (declaration?.type === 'FunctionDeclaration' && declaration.id) {
      candidates.push({ exportName: declaration.id.name, init: declaration, node: declaration });
    } else if (!declaration && !statement.source) {
      for (const specifier of statement.specifiers) {
        if (specifier.type !== 'ExportSpecifier' || specifier.exportKind === 'type') continue;
        const local = specifier.local.name;
        const exported =
          specifier.exported.type === 'Identifier'
            ? specifier.exported.name
            : specifier.exported.value;
        const init = scope.bindings.get(local);
        if (init) candidates.push({ exportName: exported, init, node: specifier });
      }
    }
  }

  // CSF2 assignments: `Primary.args = {...}`, `Primary.storyName = '...'`.
  const assignments = new Map<string, Array<{ key: string; value: Node }>>();
  for (const statement of body) {
    if (
      statement.type === 'ExpressionStatement' &&
      statement.expression.type === 'AssignmentExpression' &&
      statement.expression.operator === '=' &&
      statement.expression.left.type === 'MemberExpression' &&
      !statement.expression.left.computed &&
      statement.expression.left.object.type === 'Identifier' &&
      statement.expression.left.property.type === 'Identifier'
    ) {
      const name = statement.expression.left.object.name;
      const list = assignments.get(name) ?? [];
      list.push({
        key: statement.expression.left.property.name,
        value: statement.expression.right,
      });
      assignments.set(name, list);
    }
  }

  if (
    body.some(
      (statement) =>
        (statement.type === 'ExportAllDeclaration' ||
          statement.type === 'ExportNamedDeclaration') &&
        statement.source &&
        statement.exportKind !== 'type',
    )
  ) {
    warn(
      context,
      'Re-exported stories (`export ... from`) are not followed; stories from other files are not listed here.',
    );
  }

  const stories: Story[] = [];
  let sawObject = false;
  let sawFunction = false;

  for (const candidate of candidates) {
    const { exportName } = candidate;
    if (exportName === '__namedExportsOrder' || exportName === 'default') continue;
    const included = matchesFilter(exportName, includeFilter, context);
    const excluded = matchesFilter(exportName, excludeFilter, context);
    if (included === false || excluded === true) continue;

    context.storyWork = 0;
    context.overBudget = false;
    const draft = emptyDraft();
    mergeArgs(draft, metaDraft);
    for (const limitation of metaDraft.limitations) addLimitation(draft, limitation);

    const init = unwrap(candidate.init);

    if (init?.type === 'ObjectExpression') {
      sawObject = true;
      applyObject(draft, init, context, 'story');
    } else if (isFunction(init)) {
      sawFunction = true;
      if (!isDefaultRender(init, componentLocal)) {
        addLimitation(draft, {
          kind: 'render',
          reason: 'The story is a function that renders more than the component with its args.',
        });
      }
    } else if (
      init?.type === 'CallExpression' &&
      init.callee.type === 'MemberExpression' &&
      !init.callee.computed &&
      init.callee.property.type === 'Identifier' &&
      init.callee.property.name === 'bind' &&
      init.callee.object.type === 'Identifier'
    ) {
      sawFunction = true;
      const template = resolveNode(init.callee.object, scope);
      if (!(isFunction(template) && isDefaultRender(template, componentLocal))) {
        addLimitation(draft, {
          kind: 'render',
          reason: 'The story template renders more than the component with its args.',
        });
      }
    } else {
      addLimitation(draft, {
        kind: 'unsupported',
        reason: 'Story form Snoop does not recognize statically.',
      });
    }

    for (const { key, value } of assignments.get(exportName) ?? []) {
      if (key === 'args') {
        applyArgs(draft, value, context);
      } else if (key === 'storyName') {
        const literal = literalValue(value);
        if (typeof literal === 'string') draft.name = literal;
      } else if (key === 'render') {
        addLimitation(draft, {
          kind: 'render',
          reason: 'Has a custom render function that Snoop cannot reproduce without Storybook.',
        });
      } else if (CUSTOM_KEYS[key]) {
        const { kind, label } = CUSTOM_KEYS[key];
        addLimitation(draft, { kind, reason: `Has ${label}, which need Storybook to run.` });
      }
    }

    context.drafts.set(exportName, draft);
    context.memo.clear();

    stories.push({
      id: `story:${file}#${exportName}`,
      exportName,
      name: draft.name ?? startCase(exportName),
      loc: range(candidate.node),
      args: draft.args,
      skippedArgs: [...draft.skipped].sort(),
      limitations: draft.limitations,
    });
  }

  return {
    analysis: {
      file,
      hash,
      format: sawFunction && !sawObject ? 'csf2' : 'csf3',
      ...(title ? { title } : {}),
      ...(componentLocal ? { componentLocal } : {}),
      imports,
      argTypes,
      stories,
      warnings: context.warnings,
    },
  };
}

export interface StorybookConfigRead {
  configFile?: string;
  status: 'read' | 'unparseable' | 'none';
  /** Project-relative globs (no negations). */
  globs: string[];
  /** Project-relative globs to exclude (from `!` entries). */
  ignore: string[];
  warning?: string;
}

/** Find `stories` in a parsed `main.*`. Returns undefined when it is not a static list. */
function findStoriesNode(body: readonly Statement[]): Node | undefined {
  const scope = collectScope(body);
  const fromObject = (node: Node | null | undefined): Node | undefined => {
    let object = resolveNode(node, scope);
    if (
      object?.type === 'CallExpression' &&
      unwrap(object.arguments[0])?.type === 'ObjectExpression'
    ) {
      object = unwrap(object.arguments[0]);
    }
    if (object?.type !== 'ObjectExpression') return undefined;
    for (const property of object.properties) {
      if (property.type === 'ObjectProperty' && propertyKey(property) === 'stories') {
        return resolveNode(property.value, scope) ?? undefined;
      }
    }
    return undefined;
  };

  for (const statement of body) {
    if (statement.type === 'ExportDefaultDeclaration') {
      const found = fromObject(statement.declaration);
      if (found) return found;
    } else if (
      statement.type === 'ExpressionStatement' &&
      statement.expression.type === 'AssignmentExpression' &&
      statement.expression.left.type === 'MemberExpression' &&
      statement.expression.left.object.type === 'Identifier' &&
      statement.expression.left.object.name === 'module' &&
      statement.expression.left.property.type === 'Identifier' &&
      statement.expression.left.property.name === 'exports'
    ) {
      const found = fromObject(statement.expression.right);
      if (found) return found;
    } else if (
      statement.type === 'ExportNamedDeclaration' &&
      statement.declaration?.type === 'VariableDeclaration'
    ) {
      for (const declarator of statement.declaration.declarations) {
        if (
          declarator.id.type === 'Identifier' &&
          declarator.id.name === 'stories' &&
          declarator.init
        ) {
          return resolveNode(declarator.init, scope) ?? undefined;
        }
      }
    }
  }
  return undefined;
}

function projectGlob(entry: string): { glob: string; negated: boolean } | null {
  const negated = entry.startsWith('!');
  const raw = negated ? entry.slice(1) : entry;
  const joined = posix.normalize(posix.join('.storybook', raw.replace(/\\/g, '/')));
  if (joined.startsWith('../') || joined === '..' || posix.isAbsolute(joined)) return null;
  return { glob: joined, negated };
}

/** Read `.storybook/main.*` statically. Never executes it. */
export async function readStorybookConfig(cwd: string): Promise<StorybookConfigRead> {
  for (const name of CONFIG_NAMES) {
    const file = `.storybook/${name}`;
    let source: string;
    try {
      source = await readFile(resolve(cwd, file), 'utf8');
    } catch {
      continue;
    }

    const fallback = (reason: string): StorybookConfigRead => ({
      configFile: file,
      status: 'unparseable',
      globs: [],
      ignore: [],
      warning: `${reason} Using the default story file patterns instead.`,
    });

    let body: Statement[];
    try {
      body = parseModule(source, file).program.body;
    } catch (error) {
      return fallback(
        `${file} could not be parsed (${sanitizeMessage(error instanceof Error ? error.message : 'syntax error', cwd)}).`,
      );
    }

    const stories = findStoriesNode(body);
    const list: readonly (Node | null)[] | undefined =
      stories?.type === 'ArrayExpression' ? stories.elements : stories ? [stories] : undefined;
    if (!list) {
      return fallback(`${file} has no static "stories" list.`);
    }

    const globs: string[] = [];
    const ignore: string[] = [];
    let outside = 0;
    for (const element of list) {
      const node = unwrap(element);
      let entry: string | undefined;
      const literal = literalValue(node);
      if (typeof literal === 'string') {
        entry = literal;
      } else if (node?.type === 'ObjectExpression') {
        const object = literalValueOfProperties(node);
        if (typeof object.directory === 'string') {
          const files = typeof object.files === 'string' ? object.files : DEFAULT_DIRECTORY_FILES;
          entry = `${object.directory.replace(/\/+$/, '')}/${files}`;
        }
      }
      if (entry === undefined) {
        return fallback(
          `${file} builds "stories" from values Snoop cannot read without running it.`,
        );
      }
      const mapped = projectGlob(entry);
      if (!mapped) {
        outside += 1;
        continue;
      }
      (mapped.negated ? ignore : globs).push(mapped.glob);
    }

    return {
      configFile: file,
      status: 'read',
      globs: [...new Set(globs)].sort(),
      ignore: [...new Set(ignore)].sort(),
      ...(outside > 0
        ? {
            warning: `${outside} "stories" ${outside === 1 ? 'entry points' : 'entries point'} outside the project root and ${outside === 1 ? 'was' : 'were'} skipped.`,
          }
        : {}),
    };
  }

  return { status: 'none', globs: [], ignore: [] };
}

function literalValueOfProperties(node: ObjectExpression): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const property of node.properties) {
    if (property.type !== 'ObjectProperty') continue;
    const key = propertyKey(property);
    const value = literalValue(property.value);
    if (key !== null && value !== NOT_LITERAL) result[key] = value;
  }
  return result;
}

/** Story files for a config read: the config's globs, or the default patterns. */
export async function findStoryFiles(cwd: string, config: StorybookConfigRead): Promise<string[]> {
  const patterns = config.status === 'read' ? config.globs : DEFAULT_STORY_GLOBS;
  if (patterns.length === 0) return [];
  const found = await glob(patterns, {
    cwd,
    ignore: [...STORY_IGNORED, ...config.ignore],
    absolute: false,
    onlyFiles: true,
    dot: false,
  });
  return [...new Set(found.map((entry) => entry.replace(/\\/g, '/')))]
    .filter((entry) => STORY_EXTENSION.test(entry))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * The `export ... from` lines of a file that is not part of the component scan
 * (typically a `.ts` barrel next to `.tsx` components). Empty when the file
 * cannot be read or parsed.
 */
export function readReExports(cwd: string, file: string): ReExport[] {
  let source: string;
  try {
    source = readFileSync(resolve(cwd, file), 'utf8');
  } catch {
    return [];
  }
  let body: Statement[];
  try {
    body = parseModule(source, file).program.body;
  } catch {
    return [];
  }
  const result: ReExport[] = [];
  for (const statement of body) {
    if (statement.type === 'ExportAllDeclaration' && statement.exportKind !== 'type') {
      result.push({ local: '*', exported: '*', source: statement.source.value });
    } else if (
      statement.type === 'ExportNamedDeclaration' &&
      statement.source &&
      statement.exportKind !== 'type'
    ) {
      for (const specifier of statement.specifiers) {
        if (specifier.type !== 'ExportSpecifier' || specifier.exportKind === 'type') continue;
        const exported =
          specifier.exported.type === 'Identifier'
            ? specifier.exported.name
            : specifier.exported.value;
        result.push({ local: specifier.local.name, exported, source: statement.source.value });
      }
    }
  }
  return result;
}

export interface StoryLinkContext {
  nodes: readonly ComponentNode[];
  /** Component id an import binding of a story file resolves to, or undefined. */
  resolveComponent(storyFile: string, binding: ImportBinding): string | undefined;
}

function baseName(file: string): string {
  const name = posix.basename(file).replace(STORY_EXTENSION, '');
  return name.replace(/\.(?:stories|story)$/, '');
}

/** Link a story file to a manifest component: by `meta.component` import, else by file name. */
export function linkStoryFile(analysis: StoryFileAnalysis, context: StoryLinkContext): StoryFile {
  let componentId: string | undefined;
  let confidence: 'EXTRACTED' | 'INFERRED' | undefined;

  if (analysis.componentLocal) {
    const [head, member] = analysis.componentLocal.split('.');
    const found = analysis.imports.find((entry) => entry.local === head);
    let binding: ImportBinding | undefined;
    if (found && member === undefined && found.imported !== '*') {
      binding = found;
    } else if (found && member !== undefined && found.imported === '*') {
      binding = { source: found.source, imported: member, local: analysis.componentLocal };
    }
    const resolved = binding ? context.resolveComponent(analysis.file, binding) : undefined;
    if (resolved) {
      componentId = resolved;
      confidence = 'EXTRACTED';
    }
  }

  if (!componentId) {
    const directory = posix.dirname(analysis.file);
    const names = [baseName(analysis.file)];
    const last = analysis.title?.split('/').pop()?.trim();
    if (last && !names.includes(last)) names.push(last);

    for (const name of names) {
      const sibling = context.nodes.filter(
        (node) =>
          posix.dirname(node.file) === directory &&
          posix.basename(node.file).replace(STORY_EXTENSION, '') === name,
      );
      const pick =
        sibling.find((node) => node.name === name) ??
        (sibling.length === 1 ? sibling[0] : undefined);
      const named = context.nodes.filter((node) => node.name === name);
      const found = pick ?? (named.length === 1 ? named[0] : undefined);
      if (found) {
        componentId = found.id;
        confidence = 'INFERRED';
        break;
      }
    }
  }

  return {
    file: analysis.file,
    format: analysis.format,
    ...(analysis.title ? { title: analysis.title } : {}),
    ...(analysis.componentLocal ? { componentName: analysis.componentLocal } : {}),
    ...(componentId ? { componentId } : {}),
    ...(confidence ? { confidence } : {}),
    argTypes: analysis.argTypes,
    stories: analysis.stories,
  };
}
