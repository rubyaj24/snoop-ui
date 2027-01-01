/**
 * Isolated component canvas for Next.js (dev only).
 *
 * `snoop init` adds a route file `<app>/snoop-canvas/page.snoop.tsx` that
 * renders `<SnoopCanvas />` from `snoop-ui/next/canvas`. In `next dev`,
 * `withSnoop()` adds `snoop.tsx` to `pageExtensions` (so the file is a page
 * only in development) and aliases `snoop-ui/next/canvas` to a generated
 * module under `.snoop/next-canvas/`. That module and its component map run in
 * the app, so Next compiles every component with the app's own config, CSS,
 * fonts and images, and `react` resolves from the app. In `next build` the
 * route file is not a page and `snoop-ui/next/canvas` is a stub that imports
 * nothing, so no canvas code reaches production.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import type { IsolationReport } from '@snoopui/core/server/isolation.js';
import {
  CANVAS_ISOLATION_RUNTIME_SOURCE,
  CANVAS_PROPS_RUNTIME_SOURCE,
  buildCanvasIsolationPlan,
  canvasPlanModules,
} from '@snoopui/core/server/canvas-isolation.js';

/** Request the canvas route imports; aliased to the generated module in dev. */
export const CANVAS_IMPORT = 'snoop-ui/next/canvas';
/** Generated files, relative to the project root. Snoop only writes under `.snoop/`. */
export const CANVAS_DIR = '.snoop/next-canvas';
export const CANVAS_MODULE = `${CANVAS_DIR}/canvas.mjs`;
export const CANVAS_MAP = `${CANVAS_DIR}/components.mjs`;
/** Route segment and file name of the dev-only canvas page. */
export const CANVAS_SEGMENT = 'snoop-canvas';
export const CANVAS_PAGE_FILE = 'page.snoop.tsx';
/** Extra `pageExtensions` entries that make the canvas file a page in dev only. */
export const CANVAS_PAGE_EXTENSIONS = ['snoop.tsx', 'snoop.jsx'] as const;

const NEXT_DEFAULT_PAGE_EXTENSIONS = ['tsx', 'ts', 'jsx', 'js'];
const ROUTE_FILE =
  /(?:^|\/)(?:page|layout|template|loading|error|global-error|not-found|default|route)\.[jt]sx?$/;
const SERVER_ONLY =
  /^\s*['"]use server['"]|from\s+['"](?:server-only|next\/headers|next\/server|next\/cache)['"]|import\s+['"]server-only['"]/m;
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/;

export interface CanvasComponent {
  id: string;
  name: string;
  file: string;
  exportName?: string;
}

/** Where the app directory lives: `src/app` or `app`, or undefined (Pages Router only). */
export function findAppDir(cwd: string): string | undefined {
  for (const candidate of ['src/app', 'app']) {
    if (existsSync(join(cwd, candidate))) return join(cwd, candidate);
  }
  return undefined;
}

/** The canvas route file when `snoop init` has added it. */
export function findCanvasRoute(cwd: string): string | undefined {
  const appDir = findAppDir(cwd);
  if (!appDir) return undefined;
  const file = join(appDir, CANVAS_SEGMENT, CANVAS_PAGE_FILE);
  return existsSync(file) ? file : undefined;
}

/** `pageExtensions` for dev: the app's own (or Next's defaults) plus the canvas extensions. */
export function devPageExtensions(existing: unknown): string[] {
  const base = Array.isArray(existing)
    ? existing.filter((value): value is string => typeof value === 'string')
    : NEXT_DEFAULT_PAGE_EXTENSIONS;
  return [...new Set([...base, ...CANVAS_PAGE_EXTENSIONS])];
}

/**
 * Why a component cannot be mounted in the canvas, or undefined when it can.
 * Route files are rendered by Next itself, and server-only modules cannot be
 * imported into a client page: importing one would break the canvas for every
 * component, so they are left out of the map.
 */
export function canvasExclusion(
  component: CanvasComponent,
  source: string | undefined,
): string | undefined {
  if (ROUTE_FILE.test(component.file)) {
    return `${component.file} is a Next.js route file. Next renders it; open it in the App view.`;
  }
  if (source !== undefined && SERVER_ONLY.test(source)) {
    return `${component.file} uses server-only code (server-only, next/headers, next/server, next/cache or "use server"), so it cannot be mounted in a client page. Open it in the App view.`;
  }
  const exportName = component.exportName ?? component.name;
  if (exportName !== 'default' && !EXPORT_NAME.test(exportName)) {
    return `Export "${exportName}" cannot be imported by name.`;
  }
  return undefined;
}

/**
 * The generated component map: one static `import()` per component, so Next
 * compiles them, relative to `.snoop/next-canvas/`. Deterministic: sorted by id.
 */
export function buildComponentMap(
  cwd: string,
  components: readonly CanvasComponent[],
  readSource: (file: string) => string | undefined = (file) => readText(join(cwd, file)),
  isolation?: IsolationReport,
): string {
  const available: string[] = [];
  const unavailable: string[] = [];
  const plans: string[] = [];
  const moduleSpecifiers = new Set<string>();
  const sorted = [...components].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  for (const component of sorted) {
    const absolute = resolve(cwd, component.file);
    if (relative(cwd, absolute).startsWith('..')) continue;
    const reason = canvasExclusion(component, readSource(component.file));
    if (reason) {
      unavailable.push(`  ${JSON.stringify(component.id)}: ${JSON.stringify(reason)},`);
      continue;
    }
    const specifier = relative(resolve(cwd, CANVAS_DIR), absolute).split(sep).join(posix.sep);
    const exportName = component.exportName ?? component.name;
    available.push(
      `  ${JSON.stringify(component.id)}: { name: ${JSON.stringify(component.name)}, exportName: ${JSON.stringify(exportName)}, load: () => import(${JSON.stringify(specifier)}) },`,
    );
    const plan = buildCanvasIsolationPlan(isolation?.components[component.id]);
    if (plan) {
      plans.push(`  ${JSON.stringify(component.id)}: ${JSON.stringify(plan)},`);
      for (const moduleSpecifier of canvasPlanModules(plan)) moduleSpecifiers.add(moduleSpecifier);
    }
  }

  // Wrapper and fixture modules are imported statically, so Next compiles them
  // with the app's own config, like the components.
  // A path that does not resolve is left out of the imports (one bad path
  // must not break the whole canvas) and reported to the canvas instead, which
  // shows the wrapper as Failed like the Vite canvas.
  const missing: string[] = [];
  const moduleList = [...moduleSpecifiers].sort().filter((specifier) => {
    const reason = missingModuleReason(cwd, specifier);
    if (!reason) return true;
    missing.push(`  ${JSON.stringify(specifier)}: ${JSON.stringify(reason)},`);
    return false;
  });
  const imports = moduleList.map(
    (specifier, index) =>
      `import * as isolation${index} from ${JSON.stringify(isolationImportPath(cwd, specifier))};`,
  );
  const modules = moduleList.map(
    (specifier, index) => `  ${JSON.stringify(specifier)}: isolation${index},`,
  );

  return `// Generated by Snoop for the dev-only Next.js canvas. Do not edit; rescans rewrite it.
${imports.join('\n')}${imports.length ? '\n' : ''}
export const components = {
${available.join('\n')}
};

export const unavailable = {
${unavailable.join('\n')}
};

export const isolationModules = {
${modules.join('\n')}
};

export const isolationPlans = {
${plans.join('\n')}
};

export const isolationMissing = {
${missing.join('\n')}
};
`;
}

const MODULE_EXTENSIONS = ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.mts', '.cts'];

/**
 * Why a configured wrapper/fixture module cannot be imported, or undefined.
 * Relative and absolute paths must exist on disk (with or without an extension,
 * or as a directory index); a bare package name must be installed.
 */
function missingModuleReason(cwd: string, specifier: string): string | undefined {
  if (specifier.startsWith('.') || isAbsolute(specifier)) {
    const base = resolve(cwd, specifier);
    const candidates = [
      ...MODULE_EXTENSIONS.map((extension) => `${base}${extension}`),
      ...MODULE_EXTENSIONS.slice(1).map((extension) => join(base, `index${extension}`)),
    ];
    if (candidates.some(isFile)) return undefined;
    return `Module "${specifier}" from snoop.config.ts was not found (looked relative to the project root). Fix the path and rescan.`;
  }
  // A tsconfig `paths` alias ("@/x", "~/x") or a baseUrl import ("src/x") is
  // resolved by Next, not from node_modules. Only flag names that cannot be one.
  if (/^[@~#]\//.test(specifier)) return undefined;
  const segments = specifier.split('/');
  const packageName = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
  if (!packageName || /^[a-z]+:/i.test(specifier)) return undefined;
  if (segments.length > 1 && !specifier.startsWith('@')) {
    for (const root of [cwd, join(cwd, 'src')]) {
      if (existsSync(join(root, packageName))) return undefined;
    }
  }
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'node_modules', packageName))) return undefined;
    if (dirname(dir) === dir) break;
  }
  return `Package "${packageName}" from snoop.config.ts is not installed. Install it and rescan.`;
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** A config module specifier as written in the generated file: relative paths are rebased onto `.snoop/next-canvas/`. */
function isolationImportPath(cwd: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  const rebased = relative(resolve(cwd, CANVAS_DIR), resolve(cwd, specifier))
    .split(sep)
    .join(posix.sep);
  return rebased.startsWith('.') ? rebased : `./${rebased}`;
}

/**
 * The canvas component, plain JavaScript (no JSX) so it needs no transform
 * beyond what Next applies to project files. Mirrors the Vite canvas: query
 * `component` and `props`, an error boundary, and plain-language messages.
 */
export const CANVAS_MODULE_SOURCE = `// Generated by Snoop for the dev-only Next.js canvas. Do not edit.
'use client';
import React from 'react';
import { components, unavailable, isolationModules, isolationPlans, isolationMissing } from './components.mjs';
${CANVAS_ISOLATION_RUNTIME_SOURCE}${CANVAS_PROPS_RUNTIME_SOURCE}
function loadIsolationModule(specifier) {
  const namespace = Object.hasOwn(isolationModules, specifier) ? isolationModules[specifier] : undefined;
  if (!namespace && Object.hasOwn(isolationMissing, specifier)) throw new Error(isolationMissing[specifier]);
  if (!namespace) throw new Error('Module "' + specifier + '" is not in the canvas map yet. Rescan, then reload.');
  return namespace;
}

class CanvasErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  // New props from the dashboard give a crashed component another try.
  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null;
  }
  render() {
    if (this.state.error) {
      return message(this.state.error.name + ': ' + this.state.error.message, this.state.error.stack);
    }
    return this.props.children;
  }
}

function message(text, detail) {
  return React.createElement(
    'div',
    { 'data-snoop-canvas-error': 'true', style: errorStyle },
    React.createElement('strong', null, text),
    detail ? React.createElement('pre', { style: preStyle }, detail) : null,
  );
}

async function readQuery() {
  const params = new URLSearchParams(window.location.search);
  let props = {};
  try {
    const parsed = JSON.parse(params.get('props') || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) props = parsed;
  } catch {}
  // Story args come from the server and layer above fixtures.
  const storyArgs = await snoopLoadStoryArgs(params);
  return { id: params.get('component'), props, storyArgs };
}

export default function SnoopCanvas() {
  const [state, setState] = React.useState({ status: 'loading' });

  React.useEffect(() => {
    let cancelled = false;
    let channel;
    const show = (next) => {
      if (!cancelled) setState(next);
    };
    let renders = 0;
    let queue = Promise.resolve();
    // Layers: URL placeholders < fixtures < story args < dashboard overrides.
    const render = (id, Component, props, storyArgs, overrides) => {
      const run = queue.then(() =>
        snoopApplyIsolation(React, Object.hasOwn(isolationPlans, id) ? isolationPlans[id] : undefined, Component, props, loadIsolationModule, overrides, storyArgs).then(
          (result) => {
            if (cancelled) return;
            if (renders === 0) snoopReportIsolation(id, result);
            renders += 1;
            show({ status: 'ready', element: result.element, version: renders });
          },
        ),
      );
      queue = run.catch(() => {});
      return run;
    };
    readQuery()
      .then(({ id, props, storyArgs }) => {
        if (!id) {
          show({ status: 'message', text: 'Select a component from the left sidebar.' });
          return;
        }
        if (Object.hasOwn(unavailable, id)) {
          show({ status: 'message', text: 'This component cannot be isolated: ' + unavailable[id] });
          return;
        }
        const entry = Object.hasOwn(components, id) ? components[id] : undefined;
        if (!entry) {
          show({ status: 'message', text: 'This component is not in the canvas map yet. Rescan, then reload.' });
          return;
        }
        return entry.load().then(async (module) => {
          if (cancelled) return;
          const Component = entry.exportName === 'default' ? module.default : module[entry.exportName];
          if (typeof Component !== 'function' && (typeof Component !== 'object' || Component === null)) {
            show({ status: 'message', text: 'Export "' + entry.exportName + '" is not a React component.' });
            return;
          }
          // Wait briefly for the dashboard's overrides so the first render already has them.
          channel = snoopPropsChannel(id, (next) => render(id, Component, props, storyArgs, next), 800, (cause) =>
            show({ status: 'message', text: 'Could not update the component: ' + String(cause) }),
          );
          const first = await channel.ready;
          if (!cancelled) await render(id, Component, props, storyArgs, first);
        });
      })
      .catch((error) => {
        show({ status: 'message', text: 'Failed to load the component: ' + error.message });
      })
      .finally(snoopCanvasReady);
    return () => {
      cancelled = true;
      if (channel) channel.dispose();
    };
  }, []);

  if (state.status === 'loading') return null;
  if (state.status === 'message') return message(state.text);
  return React.createElement(
    'div',
    { 'data-snoop-canvas-root': 'true', style: rootStyle },
    React.createElement(CanvasErrorBoundary, { resetKey: state.version }, state.element),
  );
}

const rootStyle = { padding: 32, boxSizing: 'border-box' };
const errorStyle = {
  margin: 32,
  maxWidth: 640,
  padding: '16px 20px',
  border: '1px solid #f3b4b4',
  borderRadius: 8,
  background: '#fff5f5',
  color: '#8e1f1f',
  font: '13px/1.5 system-ui, sans-serif',
};
const preStyle = { whiteSpace: 'pre-wrap', margin: '8px 0 0' };
`;

/** Placeholder map written before the first scan finishes, so the alias always resolves. */
const EMPTY_MAP =
  'export const components = {};\nexport const unavailable = {};\nexport const isolationModules = {};\nexport const isolationPlans = {};\nexport const isolationMissing = {};\n';

/**
 * Make sure the generated canvas files exist. Called from `withSnoop()` in dev,
 * before Next resolves the alias. Writes only under `.snoop/`.
 */
export function ensureCanvasFiles(cwd: string): { module: string; map: string } {
  const module = join(cwd, CANVAS_MODULE);
  const map = join(cwd, CANVAS_MAP);
  writeIfChanged(module, CANVAS_MODULE_SOURCE);
  if (!existsSync(map)) writeIfChanged(map, EMPTY_MAP);
  return { module, map };
}

/** Rewrite the component map after a scan; no write when nothing changed (no needless recompile). */
export function writeComponentMap(
  cwd: string,
  components: readonly CanvasComponent[],
  isolation?: IsolationReport,
): boolean {
  ensureCanvasFiles(cwd);
  return writeIfChanged(
    join(cwd, CANVAS_MAP),
    buildComponentMap(cwd, components, undefined, isolation),
  );
}

function writeIfChanged(path: string, text: string): boolean {
  if (readText(path) === text) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
  return true;
}

function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}
