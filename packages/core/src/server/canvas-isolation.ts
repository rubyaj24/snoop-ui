import type { ComponentIsolation } from './isolation.js';

/**
 * The protocol both canvases (Vite and Next) share. The server side turns the
 * resolved isolation of one component into a plain JSON plan; the canvas side
 * runs `CANVAS_ISOLATION_RUNTIME_SOURCE` over it. Each adapter only supplies
 * how a configured module specifier becomes a module namespace.
 */
export interface CanvasIsolationPlan {
  /** Wrappers, outermost first. `module` is the specifier as written in the config. */
  providers: { name: string; module: string; export: string; props: Record<string, unknown> }[];
  /** Mock values by prop name: inline JSON, or an export of a module. */
  fixtures: Record<string, { value: unknown } | { module: string; export: string }>;
}

/** The plan for one component, or undefined when it has no wrappers or fixtures. */
export function buildCanvasIsolationPlan(
  isolation: ComponentIsolation | undefined,
): CanvasIsolationPlan | undefined {
  if (!isolation) return undefined;
  const fixtures: CanvasIsolationPlan['fixtures'] = {};
  for (const prop of Object.keys(isolation.fixtures).sort()) {
    const fixture = isolation.fixtures[prop];
    if (!fixture) continue;
    fixtures[prop] =
      'module' in fixture
        ? { module: fixture.module, export: fixture.export }
        : { value: fixture.value };
  }
  if (isolation.providers.length === 0 && Object.keys(fixtures).length === 0) return undefined;
  return {
    providers: isolation.providers.map((provider) => ({
      name: provider.name,
      module: provider.module,
      export: provider.export,
      props: provider.props,
    })),
    fixtures,
  };
}

/** Every module specifier a plan imports, sorted and unique. */
export function canvasPlanModules(plan: CanvasIsolationPlan | undefined): string[] {
  if (!plan) return [];
  const modules = new Set<string>();
  for (const provider of plan.providers) modules.add(provider.module);
  for (const fixture of Object.values(plan.fixtures)) {
    if ('module' in fixture) modules.add(fixture.module);
  }
  return [...modules].sort();
}

/**
 * Plain JavaScript (no imports, no backticks) that both canvases embed.
 *
 * `snoopApplyIsolation(React, plan, Component, defaults, loadModule, overrides)`
 * resolves the wrapper and fixture modules through `loadModule(specifier)`,
 * builds the element with wrappers nested in configured order, and returns
 * `{ element, props, applied, errors }`. Props layer as defaults (the canvas
 * URL's placeholders) < fixtures < overrides (the dashboard's live prop
 * overrides). A wrapper that cannot load is skipped and reported, never
 * thrown, so the canvas still renders.
 *
 * `snoopReportIsolation(componentId, result)` publishes the outcome on the
 * body (`data-snoop-canvas-providers`, `data-snoop-canvas-provider-errors`) and
 * to the parent window with `postMessage`.
 */
export const CANVAS_ISOLATION_RUNTIME_SOURCE = `
function snoopPick(namespace, exportName) {
  if (!namespace) return undefined;
  return exportName === 'default' ? namespace.default : namespace[exportName];
}

function snoopIsComponent(value) {
  return typeof value === 'function' || (typeof value === 'object' && value !== null);
}

async function snoopApplyIsolation(React, plan, Component, defaults, loadModule, overrides, storyArgs) {
  const applied = [];
  const errors = [];
  const cache = new Map();
  const load = (specifier) => {
    if (!cache.has(specifier)) {
      cache.set(specifier, Promise.resolve().then(() => loadModule(specifier)));
    }
    return cache.get(specifier);
  };

  const wrappers = [];
  for (const provider of (plan && plan.providers) || []) {
    try {
      const wrapper = snoopPick(await load(provider.module), provider.export);
      if (!snoopIsComponent(wrapper)) {
        throw new Error('export "' + provider.export + '" of ' + provider.module + ' is not a React component');
      }
      wrappers.push({ provider, wrapper });
      applied.push(provider.name);
    } catch (cause) {
      errors.push({ kind: 'provider', name: provider.name, message: String((cause && cause.message) || cause) });
    }
  }

  const fixtureProps = {};
  for (const [prop, fixture] of Object.entries((plan && plan.fixtures) || {})) {
    if ('module' in fixture) {
      try {
        const value = snoopPick(await load(fixture.module), fixture.export);
        if (value === undefined) {
          throw new Error('export "' + fixture.export + '" not found in ' + fixture.module);
        }
        fixtureProps[prop] = value;
      } catch (cause) {
        errors.push({ kind: 'fixture', name: prop, message: String((cause && cause.message) || cause) });
      }
    } else {
      fixtureProps[prop] = fixture.value;
    }
  }

  const props = Object.assign({}, defaults, fixtureProps, storyArgs, overrides);
  const sources = {};
  for (const [layer, values] of [['default', defaults], ['fixture', fixtureProps], ['story', storyArgs], ['override', overrides]]) {
    for (const key of Object.keys(values || {})) sources[key] = layer;
  }
  let element = React.createElement(Component, props);
  for (let index = wrappers.length - 1; index >= 0; index--) {
    const entry = wrappers[index];
    element = React.createElement(entry.wrapper, entry.provider.props || {}, element);
  }
  return { element, props, applied, errors, sources };
}

function snoopReportIsolation(componentId, result) {
  try {
    document.body.setAttribute('data-snoop-canvas-providers', JSON.stringify(result.applied));
    document.body.setAttribute('data-snoop-canvas-provider-errors', JSON.stringify(result.errors));
    window.parent.postMessage({
      source: 'snoop-canvas',
      type: 'isolation',
      component: componentId,
      applied: result.applied,
      errors: result.errors,
    }, window.location.origin);
  } catch {}
}

// A story is carried by id only (?story=<id>). Its args come from the Snoop
// server, so the URL stays short however large the args are.
async function snoopLoadStoryArgs(params) {
  const story = params.get('story');
  if (!story) return {};
  const component = params.get('component') || '';
  let token;
  try {
    const session = await fetch('/__snoop/session', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!session.ok) throw new Error('HTTP ' + session.status);
    token = (await session.json()).token;
  } catch (cause) {
    throw new Error('Could not reach the Snoop server from the canvas to load the story args (' + String(cause && cause.message || cause) + '). The canvas needs /__snoop on its own origin; with Next.js, withSnoop() provides it.');
  }
  const query = new URLSearchParams({ component, story });
  const response = await fetch('/__snoop/stories?' + query.toString(), {
    headers: { Accept: 'application/json', 'x-snoop-token': token },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not load the story args (HTTP ' + response.status + ').');
  return body.args && typeof body.args === 'object' && !Array.isArray(body.args) ? body.args : {};
}

// Tells the dashboard the canvas document loaded and ran, whether it rendered
// the component or a plain-language message.
function snoopCanvasReady() {
  try {
    window.parent.postMessage({ source: 'snoop-canvas', type: 'ready' }, window.location.origin);
  } catch {}
}
`;

/**
 * Plain JavaScript (no imports, no backticks) for the live prop-override
 * channel, embedded next to `CANVAS_ISOLATION_RUNTIME_SOURCE` by both canvases.
 *
 * The dashboard posts `{ source: 'snoop-dashboard', type: 'props', component,
 * props }` to the canvas frame. `snoopPropsChannel(componentId, onChange,
 * waitMs)` announces `props-ready`, resolves with the first overrides (or `{}`
 * after `waitMs`), then calls `onChange(overrides)` for each later message (a rejection goes to
 * `onError`). Messages with invalid prop names or over 200 kB are ignored.
 * A `{ "$snoopFn": true }` value becomes a stub that reports its calls back to
 * the dashboard as `{ source: 'snoop-canvas', type: 'call', ... }`. When framed it
 * also posts `{ type: 'size', height }` (the body's height) whenever that changes. Nothing
 * from the message is evaluated: values are copied as data.
 */
export const CANVAS_PROPS_RUNTIME_SOURCE = `
var SNOOP_FN_MARKER = '$snoopFn';

function snoopIsPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  var proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function snoopDescribe(value, depth) {
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.length > 200 ? value.slice(0, 200) + '...' : value;
  if (typeof value === 'undefined') return '[undefined]';
  if (typeof value === 'function') return '[function]';
  if (typeof value !== 'object') return String(value);
  if (typeof Event !== 'undefined' && value instanceof Event) return '[' + value.type + ' event]';
  if (value.nodeType) return '[element]';
  if (depth <= 0) return '[...]';
  if (Array.isArray(value)) {
    return value.slice(0, 10).map(function (item) { return snoopDescribe(item, depth - 1); });
  }
  var out = {};
  Object.keys(value).slice(0, 10).forEach(function (key) {
    if (key !== '__proto__') out[key] = snoopDescribe(value[key], depth - 1);
  });
  return out;
}

function snoopReviveProps(value, path, emit) {
  if (Array.isArray(value)) {
    return value.map(function (item, index) {
      return snoopReviveProps(item, path + '[' + index + ']', emit);
    });
  }
  if (value !== null && typeof value === 'object') {
    if (value[SNOOP_FN_MARKER] === true) {
      return function () {
        try {
          emit(path, Array.prototype.map.call(arguments, function (arg) { return snoopDescribe(arg, 2); }));
        } catch (ignored) {}
      };
    }
    var out = {};
    Object.keys(value).forEach(function (key) {
      if (key === '__proto__') return;
      out[key] = snoopReviveProps(value[key], path ? path + '.' + key : key, emit);
    });
    return out;
  }
  return value;
}

function snoopParsePropsMessage(data, componentId) {
  if (!snoopIsPlainObject(data)) return undefined;
  if (data.source !== 'snoop-dashboard' || data.type !== 'props') return undefined;
  if (data.component !== componentId || !snoopIsPlainObject(data.props)) return undefined;
  var names = Object.keys(data.props);
  for (var i = 0; i < names.length; i++) {
    if (!/^[A-Za-z_$][\\w$-]*$/.test(names[i])) return undefined;
  }
  try {
    if (JSON.stringify(data.props).length > 200000) return undefined;
  } catch (ignored) {
    return undefined;
  }
  return data.props;
}

function snoopPropsChannel(componentId, onChange, waitMs, onError) {
  function post(message) {
    try {
      window.parent.postMessage(Object.assign({ source: 'snoop-canvas', component: componentId }, message), window.location.origin);
    } catch (ignored) {}
  }
  function emit(prop, args) {
    post({ type: 'call', prop: prop, args: args });
  }
  var first = true;
  var settle;
  var ready = new Promise(function (resolve) { settle = resolve; });
  // Without a dashboard (the canvas is its own top window) nothing can reply, so do not wait.
  var framed = window.parent !== window;
  var timer = setTimeout(function () { if (first) { first = false; settle({}); } }, framed ? waitMs : 0);
  function onMessage(event) {
    if (event.source !== window.parent) return;
    var props = snoopParsePropsMessage(event.data, componentId);
    if (!props) return;
    var overrides = snoopReviveProps(props, '', emit);
    if (first) {
      first = false;
      clearTimeout(timer);
      settle(overrides);
    } else {
      try {
        var result = onChange(overrides);
        if (result && typeof result.catch === 'function') result.catch(function (cause) { if (onError) onError(cause); });
      } catch (cause) {
        if (onError) onError(cause);
      }
    }
  }
  window.addEventListener('message', onMessage);
  post({ type: 'props-ready' });
  // Report the content height so a dashboard tile can fit the component.
  var observer;
  var lastHeight = -1;
  function reportSize() {
    var height = Math.ceil(document.body.getBoundingClientRect().height);
    if (height === lastHeight) return;
    lastHeight = height;
    post({ type: 'size', height: height });
  }
  if (framed && typeof ResizeObserver !== 'undefined') {
    try {
      observer = new ResizeObserver(reportSize);
      observer.observe(document.body);
    } catch (ignored) {}
  }
  return {
    ready: ready,
    dispose: function () {
      clearTimeout(timer);
      if (observer) observer.disconnect();
      window.removeEventListener('message', onMessage);
    },
  };
}
`;
