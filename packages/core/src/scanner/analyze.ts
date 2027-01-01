import { parse as parseSource } from '@babel/parser';
import type { ParserPlugin } from '@babel/parser';
import traverseModule from '@babel/traverse';
import type { File, JSXAttribute, Node, VariableDeclaration } from '@babel/types';
import { ERROR_CODES, builtinResolvers, parse as parseComponents } from 'react-docgen';
import type { Documentation, PropDescriptor, TypeDescriptor } from 'react-docgen';
import type { Prop, SourceRange } from '../schema/index.js';
import { collectIsolation } from './isolation.js';
import { collectJsxBlocks } from './jsx-blocks.js';
import { sanitizeMessage } from '../utils/paths.js';
import type {
  ComponentAnalysis,
  FileAnalysis,
  ImportBinding,
  JsxUsage,
  InlineStyleAnalysis,
} from './types.js';

/**
 * `@babel/traverse` ships CommonJS. Depending on how a bundler handles the
 * interop, the default import is either the traverse function itself or a
 * module object with a `default` property.
 */
const traverse =
  typeof traverseModule === 'function'
    ? traverseModule
    : (traverseModule as unknown as { default: typeof traverseModule }).default;

export interface AnalyzeFileOptions {
  absolutePath: string;
  cwd: string;
  file: string;
  hash: string;
  source: string;
}

export interface AnalyzeFileResult {
  analysis?: FileAnalysis;
  error?: {
    code: string;
    file: string;
    message: string;
  };
}

export interface ReExportInfo {
  local: string;
  exported: string;
  source: string;
}

interface DeclarationInfo {
  name: string;
  node: Node;
  start: number;
  end: number;
  loc: SourceRange;
}

interface ModuleInfo {
  declarations: Map<string, DeclarationInfo>;
  exportsByLocal: Map<string, Set<string>>;
  defaultDeclaration?: DeclarationInfo;
  reExports: ReExportInfo[];
}

const COMPONENT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
]);

export function analyzeFile(options: AnalyzeFileOptions): AnalyzeFileResult {
  const { absolutePath, cwd, file, hash, source } = options;
  const extension = absolutePath.slice(absolutePath.lastIndexOf('.'));

  let ast;
  try {
    ast = parseSource(source, {
      sourceType: 'unambiguous',
      plugins: parserPlugins(extension),
      attachComment: false,
      errorRecovery: false,
    });
  } catch (error) {
    return {
      error: {
        code: 'parse/syntax',
        file,
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Unknown syntax error',
          cwd,
        ),
      },
    };
  }

  const moduleInfo = collectModuleInfo(ast.program.body, cwd);
  const imports = collectImports(ast.program.body);
  const usages = collectJsxUsages(ast);
  const inlineStyles = collectInlineStyles(ast, file);

  let docs: Documentation[] = [];
  let docgenError: AnalyzeFileResult['error'];

  try {
    docs = parseComponents(source, {
      filename: absolutePath,
      babelOptions: {
        filename: absolutePath,
        babelrc: false,
        configFile: false,
      },
      resolver: new builtinResolvers.FindExportedDefinitionsResolver(),
    });
  } catch (error) {
    if (!isMissingDefinition(error)) {
      docgenError = {
        code: 'parse/components',
        file,
        message: sanitizeMessage(
          error instanceof Error ? error.message : 'Could not extract component metadata',
          cwd,
        ),
      };
    }
  }

  const components = buildComponents(docs, moduleInfo);
  const isolation = collectIsolation(ast, file, components, imports);
  for (const component of components) {
    const found = isolation.get(component);
    if (found) {
      component.isolationNeeds = found.needs;
      if (found.limitation) {
        component.isolationLimitation = found.limitation;
      }
    }
  }

  return {
    analysis: {
      file,
      hash,
      components,
      imports,
      usages,
      inlineStyles,
      reExports: moduleInfo.reExports,
      ...collectReferences(ast),
      jsxBlocks: collectJsxBlocks(ast, file, components),
    },
    ...(docgenError ? { error: docgenError } : {}),
  };
}

function parserPlugins(extension: string): ParserPlugin[] {
  const plugins: ParserPlugin[] = ['jsx', 'decorators-legacy', 'importAttributes'];

  if (COMPONENT_EXTENSIONS.has(extension) && extension !== '.js' && extension !== '.jsx') {
    plugins.push('typescript');
  }

  return plugins;
}

function collectModuleInfo(body: Node[], _cwd: string): ModuleInfo {
  const declarations = new Map<string, DeclarationInfo>();
  const exportsByLocal = new Map<string, Set<string>>();
  const reExports: ReExportInfo[] = [];

  const addExport = (localName: string, exportName: string) => {
    const names = exportsByLocal.get(localName) ?? new Set<string>();
    names.add(exportName);
    exportsByLocal.set(localName, names);
  };

  const addDeclaration = (name: string, node: Node) => {
    const loc = sourceRange(node);
    if (!loc) {
      return;
    }

    if (!declarations.has(name)) {
      declarations.set(name, {
        name,
        node,
        start: node.start ?? 0,
        end: node.end ?? 0,
        loc,
      });
    }
  };

  const addVariableDeclaration = (node: VariableDeclaration, exported: boolean) => {
    for (const declarator of node.declarations) {
      if (declarator.id.type !== 'Identifier') {
        continue;
      }

      addDeclaration(declarator.id.name, declarator);
      if (exported) {
        addExport(declarator.id.name, declarator.id.name);
      }
    }
  };

  let defaultDeclaration: DeclarationInfo | undefined;

  for (const statement of body) {
    switch (statement.type) {
      case 'ExportNamedDeclaration': {
        if (statement.exportKind === 'type') {
          break;
        }

        const declaration = statement.declaration;

        // Handle re-exports: `export { X } from './source'`
        if (statement.source) {
          const sourceFile = statement.source.value;
          for (const specifier of statement.specifiers) {
            if (specifier.type !== 'ExportSpecifier' || specifier.exportKind === 'type') {
              continue;
            }

            const localName = identifierName(specifier.local);
            const exportName =
              specifier.exported.type === 'Identifier'
                ? specifier.exported.name
                : specifier.exported.value;

            if (localName) {
              // The scanner resolves the raw source specifier later.
              reExports.push({
                local: localName,
                exported: exportName,
                source: sourceFile,
              });
            }
          }
          break;
        }

        switch (declaration?.type) {
          case 'FunctionDeclaration':
          case 'ClassDeclaration':
            if (declaration.id) {
              addDeclaration(declaration.id.name, declaration);
              addExport(declaration.id.name, declaration.id.name);
            }
            break;
          case 'VariableDeclaration':
            addVariableDeclaration(declaration, true);
            break;
          default:
            break;
        }

        for (const specifier of statement.specifiers) {
          if (specifier.type !== 'ExportSpecifier' || specifier.exportKind === 'type') {
            continue;
          }

          const localName = identifierName(specifier.local);
          const exportName =
            specifier.exported.type === 'Identifier'
              ? specifier.exported.name
              : specifier.exported.value;

          if (localName) {
            addExport(localName, exportName);
          }
        }
        break;
      }
      case 'ExportAllDeclaration':
        if (statement.exportKind !== 'type') {
          reExports.push({ local: '*', exported: '*', source: statement.source.value });
        }
        break;
      case 'ExportDefaultDeclaration': {
        const declaration = statement.declaration;
        const loc = sourceRange(declaration);
        if (!loc) {
          break;
        }

        const name = declarationName(declaration);
        defaultDeclaration = {
          name: name ?? 'DefaultExport',
          node: declaration,
          start: declaration.start ?? 0,
          end: declaration.end ?? 0,
          loc,
        };

        if (name) {
          addExport(name, 'default');
        }

        if (
          (declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
          declaration.id
        ) {
          addDeclaration(declaration.id.name, declaration);
        }
        break;
      }
      case 'FunctionDeclaration':
      case 'ClassDeclaration':
        if (statement.id) {
          addDeclaration(statement.id.name, statement);
        }
        break;
      case 'VariableDeclaration':
        addVariableDeclaration(statement, false);
        break;
      default:
        break;
    }
  }

  return {
    declarations,
    exportsByLocal,
    reExports,
    ...(defaultDeclaration ? { defaultDeclaration } : {}),
  };
}

function collectImports(body: Node[]): ImportBinding[] {
  const imports: ImportBinding[] = [];

  for (const statement of body) {
    if (statement.type !== 'ImportDeclaration' || statement.importKind === 'type') {
      continue;
    }

    const source = statement.source.value;

    for (const specifier of statement.specifiers) {
      if (specifier.type === 'ImportSpecifier' && specifier.importKind === 'type') {
        continue;
      }

      switch (specifier.type) {
        case 'ImportDefaultSpecifier':
          imports.push({ source, imported: 'default', local: specifier.local.name });
          break;
        case 'ImportNamespaceSpecifier':
          imports.push({ source, imported: '*', local: specifier.local.name });
          break;
        case 'ImportSpecifier': {
          const imported =
            specifier.imported.type === 'Identifier'
              ? specifier.imported.name
              : specifier.imported.value;
          imports.push({ source, imported, local: specifier.local.name });
          break;
        }
        default:
          break;
      }
    }
  }

  return imports.sort((a, b) => compare(a.local, b.local));
}

function collectInlineStyles(ast: File, file: string): InlineStyleAnalysis[] {
  const inlineStyles: InlineStyleAnalysis[] = [];

  traverse(ast, {
    JSXOpeningElement(path) {
      const name = path.node.name;

      if (name.type !== 'JSXIdentifier' || !isIntrinsicName(name.name)) {
        return;
      }

      const attribute = path.node.attributes.find(
        (candidate): candidate is JSXAttribute =>
          candidate.type === 'JSXAttribute' &&
          candidate.name.type === 'JSXIdentifier' &&
          candidate.name.name === 'style',
      );

      if (!attribute) {
        return;
      }

      const range = sourceRange(attribute);
      const line = name.loc?.start.line;
      const col = name.loc ? name.loc.start.column + 1 : 0;

      if (!range || !line || col < 1) {
        return;
      }

      inlineStyles.push({
        src: `${file}:${line}:${col}`,
        file,
        range,
        confidence: isStaticStyleObject(attribute) ? 'EXTRACTED' : 'INFERRED',
      });
    },
  });

  return inlineStyles.sort((a, b) => compare(a.src, b.src));
}

function isStaticStyleObject(attribute: JSXAttribute): boolean {
  const value = attribute.value;

  if (value?.type !== 'JSXExpressionContainer') {
    return false;
  }

  const expression = value.expression;

  return (
    expression.type === 'ObjectExpression' &&
    !expression.properties.some((property) => property.type === 'SpreadElement')
  );
}

function isIntrinsicName(name: string): boolean {
  const first = name.charAt(0);
  return first === first.toLowerCase() && first !== first.toUpperCase();
}

/** JSX children that pass a `children` prop: anything but whitespace-only text. */
function isMeaningfulChild(child: Node): boolean {
  return !(child.type === 'JSXText' && child.value.trim() === '');
}

function collectJsxUsages(ast: File): JsxUsage[] {
  const usages: JsxUsage[] = [];

  traverse(ast, {
    JSXOpeningElement(path) {
      const name = jsxName(path.node.name);
      if (!name) {
        return;
      }

      const loc = sourceRange(path.node);
      if (!loc) {
        return;
      }

      const props = new Set<string>();
      let spread = false;
      for (const attribute of path.node.attributes) {
        if (attribute.type === 'JSXSpreadAttribute') {
          spread = true;
        } else if (attribute.name.type === 'JSXIdentifier') {
          props.add(attribute.name.name);
        } else {
          props.add(`${attribute.name.namespace.name}:${attribute.name.name.name}`);
        }
      }
      const element = path.parentPath.node;
      if (element.type === 'JSXElement' && element.children.some(isMeaningfulChild)) {
        props.add('children');
      }

      usages.push({
        local: name.local,
        ...(name.member ? { member: name.member } : {}),
        start: path.node.start ?? 0,
        loc,
        props: [...props].sort(compare),
        spread,
      });
    },
  });

  return usages.sort((a, b) => a.start - b.start || compare(a.local, b.local));
}

/**
 * Names a component can be reached by without a JSX tag: `lazy(() => import())`,
 * `component={Page}`, `{ Component: Page }`, `[A, B]`, and `withAuth(Page)`.
 * The usage map treats these as references, so the target is not dead.
 */
function collectReferences(ast: File): { dynamicImports: string[]; references: string[] } {
  const dynamicImports = new Set<string>();
  const references = new Set<string>();
  const addIdentifier = (node: Node | null | undefined) => {
    if (node?.type === 'Identifier' && /^[A-Z]/.test(node.name)) {
      references.add(node.name);
    }
  };

  traverse(ast, {
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      const first = args[0];
      if (callee.type === 'Import' && first?.type === 'StringLiteral') {
        dynamicImports.add(first.value);
        return;
      }
      for (const arg of args) {
        addIdentifier(arg);
      }
    },
    JSXExpressionContainer(path) {
      if (path.parent.type === 'JSXAttribute') {
        addIdentifier(path.node.expression);
      }
    },
    ObjectProperty(path) {
      addIdentifier(path.node.value);
    },
    ArrayExpression(path) {
      for (const element of path.node.elements) {
        addIdentifier(element);
      }
    },
  });

  return {
    dynamicImports: [...dynamicImports].sort(compare),
    references: [...references].sort(compare),
  };
}

function buildComponents(docs: Documentation[], moduleInfo: ModuleInfo): ComponentAnalysis[] {
  const matched: Array<{
    start: number;
    component: ComponentAnalysis;
  }> = [];
  const usedNames = new Set<string>();

  for (const doc of docs) {
    const displayName = typeof doc.displayName === 'string' ? doc.displayName : undefined;
    let declaration = displayName ? moduleInfo.declarations.get(displayName) : undefined;

    if (!declaration && moduleInfo.defaultDeclaration) {
      if (!displayName || docs.length === 1 || moduleInfo.defaultDeclaration.name === displayName) {
        declaration = moduleInfo.defaultDeclaration;
      }
    }

    if (!declaration) {
      continue;
    }

    const exportNames = new Set(moduleInfo.exportsByLocal.get(declaration.name) ?? []);
    if (moduleInfo.defaultDeclaration?.node === declaration.node) {
      exportNames.add('default');
    }

    if (exportNames.size === 0) {
      continue;
    }

    const name = uniqueName(declaration.name, usedNames);
    const sortedExports = [...exportNames].sort(compare);
    const exportName = sortedExports.includes('default') ? 'default' : sortedExports[0];

    if (!exportName) {
      continue;
    }

    matched.push({
      start: declaration.start,
      component: {
        name,
        exportNames: sortedExports,
        loc: declaration.loc,
        start: declaration.start,
        end: declaration.end,
        props: propsFromDoc(doc),
        isolationNeeds: [],
      },
    });
  }

  matched.sort((a, b) => a.start - b.start);
  return matched.map((entry) => entry.component);
}

function propsFromDoc(doc: Documentation): Prop[] {
  const props: Prop[] = [];

  for (const [name, descriptor] of Object.entries(doc.props ?? {})) {
    const type = typeText(descriptor);
    const defaultValue = descriptor.defaultValue?.value;

    props.push({
      name,
      required: Boolean(descriptor.required),
      ...(type ? { type } : {}),
      ...(defaultValue !== undefined && defaultValue !== null
        ? { defaultValue: String(defaultValue) }
        : {}),
    });
  }

  return props.sort((a, b) => compare(a.name, b.name));
}

function typeText(descriptor: PropDescriptor): string | undefined {
  return (
    typeDescriptorText(descriptor.tsType) ??
    typeDescriptorText(descriptor.flowType) ??
    propTypeText(descriptor)
  );
}

interface NamedTypeDescriptor {
  name?: unknown;
  raw?: unknown;
  value?: unknown;
}

function typeDescriptorText(descriptor: TypeDescriptor<unknown> | undefined): string | undefined {
  if (!descriptor) {
    return undefined;
  }

  const candidate = descriptor as NamedTypeDescriptor;

  if (typeof candidate.raw === 'string' && candidate.raw.length > 0) {
    return candidate.raw;
  }

  if (candidate.name === 'literal' && typeof candidate.value === 'string') {
    return candidate.value;
  }

  if (typeof candidate.name === 'string' && candidate.name.length > 0) {
    return candidate.name;
  }

  return undefined;
}

function propTypeText(descriptor: PropDescriptor): string | undefined {
  if (!descriptor.type) {
    return undefined;
  }

  if (typeof descriptor.type.raw === 'string' && descriptor.type.raw.length > 0) {
    return descriptor.type.raw;
  }

  if (typeof descriptor.type.name === 'string') {
    return descriptor.type.name;
  }

  return undefined;
}

function jsxName(name: Node): { local: string; member?: string } | undefined {
  if (name.type === 'JSXIdentifier') {
    return isComponentName(name.name) ? { local: name.name } : undefined;
  }

  if (
    name.type === 'JSXMemberExpression' &&
    name.object.type === 'JSXIdentifier' &&
    name.property.type === 'JSXIdentifier' &&
    isComponentName(name.object.name)
  ) {
    return { local: name.object.name, member: name.property.name };
  }

  return undefined;
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

function declarationName(node: Node): string | undefined {
  switch (node.type) {
    case 'Identifier':
      return node.name;
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ClassDeclaration':
    case 'ClassExpression':
      return node.id?.name;
    case 'CallExpression': {
      const argument = node.arguments[0];
      return argument ? declarationName(argument) : undefined;
    }
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'TSTypeAssertion':
      return declarationName(node.expression);
    default:
      return undefined;
  }
}

function identifierName(node: Node): string | undefined {
  return node.type === 'Identifier' ? node.name : undefined;
}

function sourceRange(node: Node): SourceRange | undefined {
  if (!node.loc) {
    return;
  }

  return {
    start: {
      line: node.loc.start.line,
      col: node.loc.start.column + 1,
    },
    end: {
      line: node.loc.end.line,
      col: node.loc.end.column + 1,
    },
  };
}

function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name)) {
    used.add(name);
    return name;
  }

  let counter = 2;
  while (used.has(`${name}~${counter}`)) {
    counter += 1;
  }

  const unique = `${name}~${counter}`;
  used.add(unique);
  return unique;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isMissingDefinition(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === ERROR_CODES.MISSING_DEFINITION
  );
}
