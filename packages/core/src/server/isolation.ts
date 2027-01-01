import type { IsolationConfig, IsolationFixture } from '../schema/config.js';
import type {
  ComponentNode,
  IsolationLimitation,
  IsolationNeed,
  Manifest,
} from '../schema/manifest.js';

/** `supported`: renders alone. `wrappers`: needs providers. `limited`: cannot render in the canvas. */
export type IsolationStatus = 'supported' | 'wrappers' | 'limited';

export interface ResolvedIsolationProvider {
  module: string;
  export: string;
  name: string;
  props: Record<string, unknown>;
}

export interface ResolvedIsolationNeed extends IsolationNeed {
  /** A wrapper in the applied chain matches the hint by name. Null when there is no hint to match. */
  covered: boolean | null;
}

export interface ComponentIsolation {
  status: IsolationStatus;
  /** Wrappers applied to this component, outermost first. */
  providers: ResolvedIsolationProvider[];
  needs: ResolvedIsolationNeed[];
  limitation?: IsolationLimitation;
  /** Configured mock values by prop name. */
  fixtures: Record<string, IsolationFixture>;
  /** The config key that matched this component, when one did. */
  configKey?: string;
  /** Names in a list-valued `providers` override that match no configured provider. */
  unknownProviders?: string[];
  /** The provider names `isolation.providers` defines, set with `unknownProviders`. */
  knownProviders?: string[];
}

export interface IsolationReport {
  /** Wrappers configured for every component, outermost first. */
  providers: ResolvedIsolationProvider[];
  summary: { supported: number; wrappers: number; limited: number };
  /** Keyed by component id. */
  components: Record<string, ComponentIsolation>;
  /** Keys in `isolation.components` that match no scanned component. */
  unmatchedKeys: string[];
  /** Plain-language config problems, sorted and unique. */
  warnings: string[];
}

function resolveProvider(
  provider: IsolationConfig['providers'][number],
): ResolvedIsolationProvider {
  return {
    module: provider.module,
    export: provider.export,
    name:
      provider.name ??
      (provider.export === 'default' ? fallbackName(provider.module) : provider.export),
    props: provider.props,
  };
}

function fallbackName(module: string): string {
  const last = module.split('/').pop() ?? module;
  return last.replace(/\.[jt]sx?$/, '') || module;
}

/** Config keys for a component, most specific first. */
function keysFor(node: ComponentNode): string[] {
  return [node.id, `${node.file}#${node.name}`, node.file, node.name];
}

/**
 * Combine the static analysis in the manifest with `isolation` from the config:
 * which wrappers apply to each component, which detected needs they cover, and
 * the resulting status. Pure and deterministic; nothing is imported or run.
 */
export function resolveIsolation(manifest: Manifest, config: IsolationConfig): IsolationReport {
  const base = config.providers.map(resolveProvider);
  const components: Record<string, ComponentIsolation> = {};
  const usedKeys = new Set<string>();
  const summary = { supported: 0, wrappers: 0, limited: 0 };
  const warnings = new Set<string>();
  const knownNames = [...new Set(base.map((provider) => provider.name))].sort();

  for (const node of manifest.nodes) {
    const configKey = keysFor(node).find((key) => Object.hasOwn(config.components, key));
    const override = configKey ? config.components[configKey] : undefined;
    let unknownProviders: string[] = [];
    if (configKey) {
      usedKeys.add(configKey);
    }

    let chain = base;
    if (override?.providers === 'none') {
      chain = [];
    } else if (Array.isArray(override?.providers)) {
      const wanted = new Set(override.providers);
      chain = base.filter((provider) => wanted.has(provider.name));
      unknownProviders = [...wanted].filter((name) => !knownNames.includes(name)).sort();
      if (unknownProviders.length > 0) {
        warnings.add(
          `isolation.components["${configKey}"].providers names ${unknownProviders
            .map((name) => `"${name}"`)
            .join(
              ', ',
            )}, which ${unknownProviders.length === 1 ? 'is' : 'are'} not in isolation.providers. Known providers: ${knownNames.length > 0 ? knownNames.join(', ') : '(none)'}.`,
        );
      }
    }
    const applied = [...chain, ...(override?.extraProviders ?? []).map(resolveProvider)];
    const names = new Set(applied.map((provider) => provider.name));

    const needs = (node.isolation?.needs ?? []).map((need) => ({
      ...need,
      covered: need.provider ? names.has(need.provider) : null,
    }));
    const limitation = node.isolation?.limitation;
    const status: IsolationStatus = limitation
      ? 'limited'
      : needs.length > 0
        ? 'wrappers'
        : 'supported';
    summary[status === 'wrappers' ? 'wrappers' : status]++;

    components[node.id] = {
      status,
      providers: applied,
      needs,
      ...(limitation ? { limitation } : {}),
      fixtures: override?.fixtures ?? {},
      ...(configKey ? { configKey } : {}),
      ...(unknownProviders.length > 0 ? { unknownProviders, knownProviders: knownNames } : {}),
    };
  }

  return {
    providers: base,
    summary,
    components,
    unmatchedKeys: Object.keys(config.components)
      .filter((key) => !usedKeys.has(key))
      .sort(),
    warnings: [...warnings].sort(),
  };
}
