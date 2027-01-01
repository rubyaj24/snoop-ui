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
 * `snoopApplyIsolation(React, plan, Component, urlProps, loadModule)` resolves
 * the wrapper and fixture modules through `loadModule(specifier)`, builds the
 * element with wrappers nested in configured order, and returns
 * `{ element, props, applied, errors }`. Fixtures are defaults: props from the
 * canvas URL (the dashboard's prop overrides) win. A wrapper that cannot load
 * is skipped and reported, never thrown, so the canvas still renders.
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

async function snoopApplyIsolation(React, plan, Component, urlProps, loadModule) {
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

  const props = Object.assign({}, fixtureProps, urlProps);
  let element = React.createElement(Component, props);
  for (let index = wrappers.length - 1; index >= 0; index--) {
    const entry = wrappers[index];
    element = React.createElement(entry.wrapper, entry.provider.props || {}, element);
  }
  return { element, props, applied, errors };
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
    }, '*');
  } catch {}
}
`;
