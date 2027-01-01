import { posix, resolve, sep } from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';
import type { Manifest, ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { IsolationReport } from '@snoopui/core/server/isolation.js';
import {
  CANVAS_ISOLATION_RUNTIME_SOURCE,
  CANVAS_PROPS_RUNTIME_SOURCE,
  buildCanvasIsolationPlan,
  canvasPlanModules,
  type CanvasIsolationPlan,
} from '@snoopui/core/server/canvas-isolation.js';

export const CANVAS_PATH = '/__snoop/canvas.html';
export const VIRTUAL_CANVAS_ID = 'virtual:snoop-canvas';
const RESOLVED_CANVAS_ID = `\0${VIRTUAL_CANVAS_ID}`;
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/;

export interface CanvasState {
  root: string;
  manifest: Manifest;
  styles: StyleIndex;
  /** Resolved `isolation` config: wrappers and fixtures applied around each component. */
  isolation?: IsolationReport;
}

/** How one configured module specifier loads in the canvas. */
export type CanvasModuleEntry = { url: string } | { error: string };

/** The isolation payload the canvas reads from `data-snoop-canvas-isolation`. */
export interface CanvasIsolationPayload {
  plan: CanvasIsolationPlan;
  modules: Record<string, CanvasModuleEntry>;
}

/**
 * Turn the plan's module specifiers into `/@fs` URLs using Vite's own resolver,
 * so aliases, extensions and packages behave as they do in the app.
 */
export async function resolveCanvasIsolation(
  plan: CanvasIsolationPlan | undefined,
  root: string,
  resolveId: (specifier: string, importer: string) => Promise<string | undefined>,
): Promise<CanvasIsolationPayload | undefined> {
  if (!plan) return undefined;
  const modules: Record<string, CanvasModuleEntry> = {};
  const base = resolve(root).split(sep).join('/');
  for (const specifier of canvasPlanModules(plan)) {
    try {
      const id = await resolveId(specifier, resolve(root, 'index.html'));
      const file = id?.split('?')[0]?.split(sep).join('/');
      if (!file || !posix.isAbsolute(file)) {
        modules[specifier] = { error: `Could not resolve "${specifier}" from the project root.` };
        continue;
      }
      // Files inside the root must load under their root-relative URL, the one
      // the component's own imports use. A different URL is a second module
      // instance, so a React context created there would not match.
      modules[specifier] = {
        url: file.startsWith(`${base}/`) ? file.slice(base.length) : `/@fs${file}`,
      };
    } catch (cause) {
      modules[specifier] = { error: `Could not resolve "${specifier}": ${String(cause)}` };
    }
  }
  return { plan, modules };
}

/**
 * Escape a value for interpolation into an HTML attribute.
 */
export function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toProjectUrl(file: string, root: string): string | undefined {
  if (
    file.includes('\\') ||
    posix.isAbsolute(file) ||
    file.split('/').includes('..') ||
    (!file.endsWith('.tsx') &&
      !file.endsWith('.ts') &&
      !file.endsWith('.jsx') &&
      !file.endsWith('.js') &&
      !file.endsWith('.css'))
  ) {
    return undefined;
  }

  const base = resolve(root);
  const absolute = resolve(base, file);
  if (!absolute.startsWith(`${base}${sep}`)) return undefined;
  return `/@fs${absolute.split(sep).join('/')}`;
}

/**
 * Resolve a manifest component to a Vite-importable URL. Files outside the
 * project root or with dynamic export names are refused.
 */
export function resolveCanvasComponent(
  node: ComponentNode,
  root: string,
): { url: string; exportName: string } | { error: string } {
  const exportName = node.exportName ?? node.name;
  if (exportName !== 'default' && !EXPORT_NAME.test(exportName)) {
    return { error: `Unsupported export name "${exportName}"` };
  }

  const url = toProjectUrl(node.file, root);
  if (!url) return { error: `Unsafe component path "${node.file}"` };
  return { url, exportName };
}

/**
 * Collect the project's non-module stylesheets from the style index so the
 * canvas loads the same global CSS and Tailwind entry as the host app.
 */
export function resolveCanvasStyles(styles: StyleIndex, root: string): string[] {
  const files = new Set<string>();
  for (const rule of styles.rules) {
    if (rule.module || !rule.file.endsWith('.css')) continue;
    const url = toProjectUrl(rule.file, root);
    if (url) files.add(url);
  }
  return [...files].sort();
}

export interface CanvasAttributes {
  componentId: string;
  componentName?: string;
  url?: string;
  exportName?: string;
  cssUrls?: string[];
  error?: string;
  isolation?: CanvasIsolationPayload;
}

/** Inline script that defines one literal `import()` per wrapper or fixture module. */
function isolationModulesScript(isolation: CanvasIsolationPayload | undefined): string {
  if (!isolation) return '';
  const entries = Object.entries(isolation.modules).map(([specifier, entry]) => {
    const load =
      'url' in entry
        ? `() => import(${JSON.stringify(entry.url)})`
        : `() => Promise.reject(new Error(${JSON.stringify(entry.error)}))`;
    return `${JSON.stringify(specifier)}: ${load}`;
  });
  // `<` is escaped so no value can close the script element.
  const body = `window.__SNOOP_CANVAS_MODULES__ = { ${entries.join(', ')} };`.replace(
    /</g,
    '\\u003c',
  );
  return `<script type="module">${body}</script>\n    `;
}

/**
 * Build the isolated component canvas HTML. `transformIndexHtml` injects Vite's
 * client, React refresh preamble, and the Snoop runtime agent exactly as it
 * does for the host app, so the canvas and the app share one measurement
 * protocol.
 */
export function buildCanvasHtml(attributes: CanvasAttributes): string {
  const attrs = [
    ['data-snoop-canvas-component', attributes.componentId],
    ['data-snoop-canvas-name', attributes.componentName ?? ''],
    ['data-snoop-canvas-url', attributes.url ?? ''],
    ['data-snoop-canvas-export', attributes.exportName ?? 'default'],
    ['data-snoop-canvas-css', (attributes.cssUrls ?? []).join(',')],
    ['data-snoop-canvas-load-error', attributes.error ?? ''],
    [
      'data-snoop-canvas-isolation',
      attributes.isolation ? JSON.stringify(attributes.isolation) : '',
    ],
  ]
    .map(([key, value]) => {
      const valueStr = value !== undefined ? value : '';
      return `${key}="${escapeHtmlAttribute(valueStr)}"`;
    })
    .join(' ');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Snoop canvas</title>
    <style>
      html, body { margin: 0; min-height: 100%; }
      body {
        background: #f7f8fa;
        color: #1f2933;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        padding: 32px;
        box-sizing: border-box;
      }
      #root { min-height: 100%; }
      [data-snoop-canvas-error] {
        max-width: 640px;
        padding: 16px 20px;
        border: 1px solid #f3b4b4;
        border-radius: 8px;
        background: #fff5f5;
        color: #8e1f1f;
        font-size: 13px;
        line-height: 1.5;
      }
      [data-snoop-canvas-error] pre { white-space: pre-wrap; margin: 8px 0 0; }
    </style>
  </head>
  <body ${attrs}>
    <div id="root"></div>
    ${isolationModulesScript(attributes.isolation)}<script type="module">import '${VIRTUAL_CANVAS_ID}';</script>
  </body>
</html>
`;
}

/**
 * The ESM module that mounts the selected component into the canvas. Plain
 * JavaScript (no JSX) so Vite's import analysis resolves the project imports
 * without an extra transpile step.
 */
export const CANVAS_ENTRY_SOURCE = `import React from 'react';
import { createRoot } from 'react-dom/client';
${CANVAS_ISOLATION_RUNTIME_SOURCE}${CANVAS_PROPS_RUNTIME_SOURCE}
function readIsolationPlan() {
  const raw = document.body.getAttribute('data-snoop-canvas-isolation');
  if (!raw) return undefined;
  try {
    return JSON.parse(raw).plan;
  } catch {
    return undefined;
  }
}

// The canvas page lists wrapper and fixture modules as literal import() calls,
// so Vite rewrites them to the same URLs the component's own imports use and a
// React context created there is the one the component reads.
function loadIsolationModule(specifier) {
  const modules = window.__SNOOP_CANVAS_MODULES__ || {};
  const load = Object.hasOwn(modules, specifier) ? modules[specifier] : undefined;
  if (!load) throw new Error('Unknown module "' + specifier + '"');
  return load();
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
  componentDidCatch() {
    // Displayed in the canvas itself.
  }
  render() {
    if (this.state.error) {
      return React.createElement('div', { 'data-snoop-canvas-error': 'true' },
        React.createElement('strong', null, this.state.error.name + ': ' + this.state.error.message),
        React.createElement('pre', null, this.state.error.stack || ''));
    }
    return this.props.children;
  }
}

function readUrlProps(params) {
  const raw = params.get('props');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function showError(message) {
  const root = document.getElementById('root');
  if (!root) return;
  root.textContent = '';
  root.appendChild(Object.assign(document.createElement('div'), {
    'data-snoop-canvas-error': 'true',
    textContent: message,
  }));
}

async function mount() {
  const root = document.getElementById('root');
  if (!root) return;
  const body = document.body;
  const error = body.getAttribute('data-snoop-canvas-load-error');
  const url = body.getAttribute('data-snoop-canvas-url');
  const exportName = body.getAttribute('data-snoop-canvas-export') || 'default';
  const css = (body.getAttribute('data-snoop-canvas-css') || '').split(',').filter(Boolean);

  if (error) {
    showError(error);
    return;
  }
  if (!url) {
    showError(body.getAttribute('data-snoop-canvas-component')
      ? 'No component selected.'
      : 'Select a component from the left sidebar.');
    return;
  }

  await Promise.allSettled(css.map((entry) => import(/* @vite-ignore */ entry)));

  try {
    const module = await import(/* @vite-ignore */ url);
    const Component = exportName === 'default' ? module.default : module[exportName];
    if (typeof Component !== 'function' && typeof Component !== 'object') {
      showError('Export "' + exportName + '" is not a React component.');
      return;
    }
    const componentId = body.getAttribute('data-snoop-canvas-component');
    const plan = readIsolationPlan();
    const defaults = readUrlProps(new URLSearchParams(location.search));
    const storyArgs = await snoopLoadStoryArgs(new URLSearchParams(location.search));
    const reactRoot = createRoot(root);
    let renders = 0;
    let queue = Promise.resolve();
    // Layers: URL placeholders < fixtures < story args < dashboard overrides.
    const render = (overrides) => {
      const run = queue.then(async () => {
        const result = await snoopApplyIsolation(
          React,
          plan,
          Component,
          defaults,
          loadIsolationModule,
          overrides,
          storyArgs,
        );
        if (renders === 0) snoopReportIsolation(componentId, result);
        renders += 1;
        reactRoot.render(
          React.createElement(CanvasErrorBoundary, { resetKey: renders }, result.element),
        );
      });
      queue = run.catch(() => {});
      return run;
    };
    // Wait briefly for the dashboard's overrides so the first render already has them.
    const channel = snoopPropsChannel(componentId, render, 800, function (cause) {
      showError('Could not update the component: ' + String(cause));
    });
    await render(await channel.ready);
  } catch (cause) {
    showError('Could not load the component: ' + String(cause));
  }
}

mount().finally(snoopCanvasReady);
`;

/**
 * Serve the isolated component canvas at `/__snoop/canvas.html` and mount it
 * through a virtual module. The component itself is imported from its manifest
 * file location with Vite's own transform pipeline, so source tags, CSS
 * Modules, and Tailwind work identically to the host app.
 */
export function createCanvasPlugin(getState: () => CanvasState): Plugin {
  return {
    name: 'snoop:canvas',
    apply: 'serve',
    enforce: 'pre',
    resolveId(id) {
      if (id === VIRTUAL_CANVAS_ID || id === RESOLVED_CANVAS_ID) {
        return RESOLVED_CANVAS_ID;
      }
      return undefined;
    },
    load(id) {
      if (id === RESOLVED_CANVAS_ID) {
        return CANVAS_ENTRY_SOURCE;
      }
      return undefined;
    },
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        let url: URL;
        try {
          url = new URL(req.url ?? '/', 'http://snoop.local');
        } catch {
          next();
          return;
        }

        if (url.pathname !== CANVAS_PATH) {
          next();
          return;
        }

        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.statusCode = 405;
          res.setHeader('Allow', 'GET, HEAD');
          res.end('Method not allowed');
          return;
        }

        try {
          const state = getState();
          const componentId = url.searchParams.get('component') ?? '';
          const node = state.manifest.nodes.find((entry) => entry.id === componentId);
          const attributes: CanvasAttributes = { componentId, componentName: node?.name };

          if (componentId && !node) {
            attributes.error = `Component "${componentId}" is not in the manifest. Run a rescan.`;
          } else if (node) {
            const resolved = resolveCanvasComponent(node, state.root);
            if ('error' in resolved) {
              attributes.error = resolved.error;
            } else {
              attributes.url = resolved.url;
              attributes.exportName = resolved.exportName;
              attributes.cssUrls = resolveCanvasStyles(state.styles, state.root);
              attributes.isolation = await resolveCanvasIsolation(
                buildCanvasIsolationPlan(state.isolation?.components[node.id]),
                state.root,
                async (specifier, importer) =>
                  (await server.pluginContainer.resolveId(specifier, importer))?.id,
              );
            }
          }

          const html = await server.transformIndexHtml(CANVAS_PATH, buildCanvasHtml(attributes));
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(req.method === 'HEAD' ? undefined : html);
        } catch (error) {
          server.config.logger.error(`[snoop] canvas failed: ${String(error)}`);
          res.statusCode = 500;
          res.end('The Snoop canvas could not be loaded.');
        }
      });
    },
  };
}
