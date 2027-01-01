import traverseModule from '@babel/traverse';
import type { File, Function as FunctionNode, Node } from '@babel/types';
import type { IsolationLimitation, IsolationNeed } from '../schema/index.js';
import type { ComponentAnalysis, ImportBinding } from './types.js';

const traverse =
  typeof traverseModule === 'function'
    ? traverseModule
    : (traverseModule as unknown as { default: typeof traverseModule }).default;

type NeedTemplate = Pick<IsolationNeed, 'kind'> & { provider?: string };

/**
 * Hooks and components that need a wrapper, keyed by the package they are
 * imported from. An import from one of these packages makes the need EXTRACTED.
 */
const QUERY: NeedTemplate = { kind: 'store', provider: 'QueryClientProvider' };
const REDUX: NeedTemplate = { kind: 'store', provider: 'Provider' };
const ROUTER: NeedTemplate = { kind: 'router', provider: 'Router' };
const THEME: NeedTemplate = { kind: 'theme', provider: 'ThemeProvider' };

const KNOWN_SYMBOLS: Record<string, Record<string, NeedTemplate>> = {
  '@tanstack/react-query': {
    useQuery: QUERY,
    useQueries: QUERY,
    useInfiniteQuery: QUERY,
    useSuspenseQuery: QUERY,
    useMutation: QUERY,
    useQueryClient: QUERY,
    useIsFetching: QUERY,
  },
  'react-redux': { useSelector: REDUX, useDispatch: REDUX, useStore: REDUX },
  'react-router': routerSymbols(),
  'react-router-dom': routerSymbols(),
  'next/navigation': {
    useRouter: ROUTER,
    usePathname: ROUTER,
    useSearchParams: ROUTER,
    useParams: ROUTER,
  },
  'next-themes': { useTheme: THEME },
  'styled-components': { useTheme: THEME },
  '@emotion/react': { useTheme: THEME },
  '@mui/material': { useTheme: THEME },
  '@mui/material/styles': { useTheme: THEME },
  'react-intl': { useIntl: { kind: 'context', provider: 'IntlProvider' } },
  'react-i18next': { useTranslation: { kind: 'context', provider: 'I18nextProvider' } },
};

function routerSymbols(): Record<string, NeedTemplate> {
  return Object.fromEntries(
    [
      'useNavigate',
      'useLocation',
      'useParams',
      'useMatch',
      'useSearchParams',
      'useHref',
      'useOutlet',
      'Link',
      'NavLink',
      'Outlet',
    ].map((name) => [name, ROUTER]),
  );
}

/** Local hooks matched by name only. These needs are INFERRED. */
const HEURISTIC_HOOK =
  /^use(?:Theme|Router|Navigate|Auth|Session|Store|Query|Intl|I18n|Translat\w*|Toast|Config|\w+Context)$/;

const SERVER_ONLY_MODULES = new Set(['server-only', 'next/headers']);
const NEXT_ROUTE_FILE =
  /(?:^|\/)app\/(?:.*\/)?(?:page|layout|template|loading|error|not-found|default)\.[jt]sx?$/;

export interface IsolationAnalysis {
  needs: IsolationNeed[];
  limitation?: IsolationLimitation;
}

/**
 * Static provider and context detection. It reads calls and JSX in one file and
 * attributes each to the smallest enclosing component. It never runs the code
 * and does not follow custom hooks into other files, so a need hidden behind a
 * local hook is only found when the hook name matches a known pattern (INFERRED).
 */
export function collectIsolation(
  ast: File,
  file: string,
  components: readonly ComponentAnalysis[],
  imports: readonly ImportBinding[],
): Map<ComponentAnalysis, IsolationAnalysis> {
  const byLocal = new Map(imports.map((binding) => [binding.local, binding]));
  const base = file.slice(file.lastIndexOf('/') + 1);
  const result = new Map<ComponentAnalysis, IsolationAnalysis>();
  const seen = new Map<ComponentAnalysis, Set<string>>();

  for (const component of components) {
    result.set(component, { needs: [] });
    seen.set(component, new Set());
  }

  const owner = (node: Node): ComponentAnalysis | undefined => {
    const start = node.start ?? -1;
    let best: ComponentAnalysis | undefined;
    for (const component of components) {
      if (start >= component.start && start < component.end) {
        if (!best || component.end - component.start < best.end - best.start) {
          best = component;
        }
      }
    }
    return best;
  };

  const add = (node: Node, need: Omit<IsolationNeed, 'evidence'>, label: string) => {
    const component = owner(node);
    const line = node.loc?.start.line;
    if (!component || !line) {
      return;
    }
    const key = need.symbol;
    const keys = seen.get(component);
    if (!keys || keys.has(key)) {
      return;
    }
    keys.add(key);
    result.get(component)?.needs.push({ ...need, evidence: `${label} · ${base}:${line}` });
  };

  const serverOnly = { found: false, module: '' };
  traverse(ast, {
    ImportDeclaration(path) {
      if (path.node.importKind !== 'type' && SERVER_ONLY_MODULES.has(path.node.source.value)) {
        serverOnly.found = true;
        serverOnly.module = path.node.source.value;
      }
    },
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      const name =
        callee.type === 'Identifier'
          ? callee.name
          : callee.type === 'MemberExpression' &&
              !callee.computed &&
              callee.object.type === 'Identifier' &&
              callee.property.type === 'Identifier'
            ? callee.property.name
            : undefined;

      if (!name) {
        return;
      }

      if (name === 'useContext') {
        const symbol = nameOf(args[0]);
        if (symbol) {
          add(
            path.node,
            {
              symbol,
              kind: contextKind(symbol),
              confidence: 'EXTRACTED',
              ...providerHint(symbol),
            },
            symbol,
          );
        }
        return;
      }

      if (callee.type !== 'Identifier') {
        return;
      }

      const binding = byLocal.get(name);
      const known = binding ? KNOWN_SYMBOLS[binding.source]?.[binding.imported] : undefined;
      if (binding && known) {
        add(
          path.node,
          { symbol: binding.imported, ...known, confidence: 'EXTRACTED' },
          `${name}()`,
        );
      } else if (binding && isLocalSource(binding.source) && HEURISTIC_HOOK.test(name)) {
        add(
          path.node,
          { symbol: name, ...heuristicTemplate(name), confidence: 'INFERRED' },
          `${name}()`,
        );
      }
    },
    JSXOpeningElement(path) {
      const tag = path.node.name;

      if (
        tag.type === 'JSXMemberExpression' &&
        tag.property.name === 'Consumer' &&
        tag.object.type === 'JSXIdentifier'
      ) {
        const symbol = tag.object.name;
        add(
          path.node,
          { symbol, kind: contextKind(symbol), confidence: 'EXTRACTED', ...providerHint(symbol) },
          symbol,
        );
        return;
      }

      if (tag.type === 'JSXIdentifier') {
        const binding = byLocal.get(tag.name);
        const known = binding ? KNOWN_SYMBOLS[binding.source]?.[binding.imported] : undefined;
        // Only components (Link, Outlet): hooks are never JSX tags.
        if (binding && known && /^[A-Z]/.test(binding.imported)) {
          add(
            path.node,
            { symbol: binding.imported, ...known, confidence: 'EXTRACTED' },
            `<${tag.name}>`,
          );
        }
      }
    },
  });

  const asyncComponents = new Set<ComponentAnalysis>();
  traverse(ast, {
    Function(path) {
      const fn = path.node as FunctionNode;
      if (!fn.async) {
        return;
      }
      const parent = path.parent;
      const declaredAt = parent.type === 'VariableDeclarator' ? (parent.start ?? -1) : -1;
      for (const component of components) {
        if (
          (fn.start === component.start && fn.end === component.end) ||
          declaredAt === component.start
        ) {
          asyncComponents.add(component);
        }
      }
    },
  });

  const routeFile = NEXT_ROUTE_FILE.test(file);

  for (const component of components) {
    const entry = result.get(component);
    if (!entry) {
      continue;
    }
    entry.needs.sort((a, b) => compare(a.symbol, b.symbol) || compare(a.kind, b.kind));
    const line = component.loc.start.line;
    if (asyncComponents.has(component)) {
      entry.limitation = {
        kind: 'async-server-component',
        confidence: 'EXTRACTED',
        reason:
          'Async server component: needs server data, so it cannot render in the browser canvas.',
        evidence: `async ${component.name} · ${base}:${line}`,
      };
    } else if (serverOnly.found) {
      entry.limitation = {
        kind: 'server-only',
        confidence: 'EXTRACTED',
        reason: `Imports ${serverOnly.module}, so it only runs on the server.`,
        evidence: `${serverOnly.module} · ${base}`,
      };
    } else if (routeFile) {
      entry.limitation = {
        kind: 'route-file',
        confidence: 'INFERRED',
        reason: 'Route file: rendered by the framework with route data and layouts.',
        evidence: `${component.name} · ${base}:${line}`,
      };
    }
  }

  return result;
}

function nameOf(node: Node | undefined): string | undefined {
  if (!node) {
    return undefined;
  }
  if (node.type === 'Identifier') {
    return node.name;
  }
  if (
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.object.type === 'Identifier' &&
    node.property.type === 'Identifier'
  ) {
    return `${node.object.name}.${node.property.name}`;
  }
  return undefined;
}

function contextKind(symbol: string): IsolationNeed['kind'] {
  return /theme/i.test(symbol) ? 'theme' : 'context';
}

/** `ThemeContext` is usually provided by `ThemeProvider`. A hint, not a fact. */
function providerHint(symbol: string): { provider?: string } {
  const match = /^([A-Za-z0-9_]+?)Context$/.exec(symbol);
  return match?.[1] ? { provider: `${match[1]}Provider` } : {};
}

function heuristicTemplate(name: string): NeedTemplate {
  if (/Theme/.test(name)) return THEME;
  if (/Router|Navigate/.test(name)) return ROUTER;
  if (/Store|Query/.test(name)) return { kind: 'store' };
  return { kind: 'context' };
}

function isLocalSource(source: string): boolean {
  return (
    source.startsWith('.') ||
    source.startsWith('/') ||
    source.startsWith('@/') ||
    source.startsWith('~/')
  );
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
