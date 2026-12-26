import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';

/** `var(--name)` and `var(--name, fallback)`; capture 1 is the custom property. */
const VAR_REFERENCE = /var\(\s*(--[\w-]+)/g;

export interface ImpactGraph {
  tokenToRules: Record<string, string[]>;
  ruleToComponents: Record<string, string[]>;
  componentToTokens: Record<string, string[]>;
  circularTokens: string[][];
  unusedTokens: string[];
}

/**
 * Build the token dependency graph from manifest and style index.
 * Maps: token → rules → components
 */
export function computeImpactGraph(manifest: Manifest, styleIndex: StyleIndex): ImpactGraph {
  const tokenToRules: Record<string, Set<string>> = {};
  const ruleToComponents: Record<string, Set<string>> = {};
  const componentToTokens: Record<string, Set<string>> = {};

  // 1. Build token → rules mapping
  for (const rule of styleIndex.rules) {
    for (const declaration of rule.declarations) {
      const tokenMatches = declaration.value.matchAll(VAR_REFERENCE);
      for (const match of tokenMatches) {
        const token = match[1];
        if (!token) continue;

        const ruleSet = tokenToRules[token] ?? new Set();
        ruleSet.add(rule.id);
        tokenToRules[token] = ruleSet;
      }
    }
  }

  // 2. Build rule → components mapping via usageMap and edges
  // First, find which components use which rules via CSS modules/selectors
  for (const rule of styleIndex.rules) {
    const componentIds = new Set<string>();

    // If it's a CSS module, the selector maps to a component
    if (rule.module) {
      const componentName = extractComponentFromSelector(rule.selector);
      if (componentName) {
        const component = manifest.nodes.find((n) => n.name === componentName);
        if (component) {
          componentIds.add(component.id);
        }
      }
    } else {
      // Global stylesheet - find components that have matching classNames
      for (const node of manifest.nodes) {
        if (node.loc && selectorMatchesComponent(rule.selector, node)) {
          componentIds.add(node.id);
        }
      }
    }

    // Also check usageMap for indirect usage
    for (const componentId of componentIds) {
      const transitive = manifest.usageMap[componentId] ?? [];
      for (const userId of transitive) {
        componentIds.add(userId);
      }
    }

    if (componentIds.size > 0) {
      ruleToComponents[rule.id] = componentIds;
    }
  }

  // 3. Build component → tokens mapping
  for (const [token, ruleIds] of Object.entries(tokenToRules)) {
    const componentIds = new Set<string>();
    for (const ruleId of ruleIds) {
      const components = ruleToComponents[ruleId] ?? new Set();
      for (const compId of components) {
        componentIds.add(compId);
      }
    }
    for (const compId of componentIds) {
      const tokenSet = componentToTokens[compId] ?? new Set();
      tokenSet.add(token);
      componentToTokens[compId] = tokenSet;
    }
  }

  // 4. Detect circular token references
  const circularTokens = detectCircularTokens(manifest.tokens);

  // 5. Find unused tokens (defined but never referenced)
  // A token used only inside another token's definition (`--brand: var(--purple-600)`)
  // is still in use.
  const referencedTokens = new Set(Object.keys(tokenToRules));
  for (const value of Object.values(manifest.tokens)) {
    for (const match of value.matchAll(VAR_REFERENCE)) {
      if (match[1]) referencedTokens.add(match[1]);
    }
  }
  const definedTokens = new Set(Object.keys(manifest.tokens));
  const unusedTokens = [...definedTokens].filter((t) => !referencedTokens.has(t));

  // Convert Sets to Arrays for JSON serialization
  return {
    tokenToRules: Object.fromEntries(Object.entries(tokenToRules).map(([k, v]) => [k, [...v]])),
    ruleToComponents: Object.fromEntries(
      Object.entries(ruleToComponents).map(([k, v]) => [k, [...v]]),
    ),
    componentToTokens: Object.fromEntries(
      Object.entries(componentToTokens).map(([k, v]) => [k, [...v]]),
    ),
    circularTokens,
    unusedTokens,
  };
}

function extractComponentFromSelector(selector: string): string | undefined {
  // For CSS Modules: .componentName_hash -> componentName
  const match = selector.match(/^\.(\w+)_/);
  if (match) return match[1];

  // For regular class selectors: .ComponentName -> ComponentName
  const simpleMatch = selector.match(/^\.([A-Z]\w*)/);
  if (simpleMatch) return simpleMatch[1];

  return undefined;
}

function selectorMatchesComponent(selector: string, component: { name: string }): boolean {
  // Simple check: does the component name appear in the selector?
  // This is a heuristic - real matching would need the actual class names
  return selector.includes(component.name);
}

function detectCircularTokens(tokens: Record<string, string>): string[][] {
  const graph = new Map<string, string[]>();

  // Build adjacency list: token -> tokens it references
  for (const [token, value] of Object.entries(tokens)) {
    const refs = value.matchAll(VAR_REFERENCE);
    const deps = [...refs].map((m) => m[1] ?? '').filter(Boolean);
    graph.set(token, deps);
  }

  const visited = new Set<string>();
  const recStack = new Set<string>();
  const cycles: string[][] = [];

  function dfs(node: string, path: string[]): void {
    visited.add(node);
    recStack.add(node);
    path.push(node);

    for (const neighbor of graph.get(node) ?? []) {
      if (!visited.has(neighbor)) {
        dfs(neighbor, [...path]);
      } else if (recStack.has(neighbor)) {
        // Found a cycle
        const cycleStart = path.indexOf(neighbor);
        const cycle = path.slice(cycleStart);
        cycle.push(neighbor);
        // Normalize cycle (rotate to start with lexicographically smallest)
        let minIdx = 0;
        for (let i = 1; i < cycle.length; i++) {
          const current = cycle[i];
          const currentMin = cycle[minIdx];
          if (current && currentMin && current < currentMin) {
            minIdx = i;
          }
        }
        const minValue = cycle[minIdx]!;
        if (!minValue) {
          // Should not happen, but handle edge case
          cycles.push([...cycle]);
          continue;
        }
        const normalized = [...cycle.slice(minIdx), ...cycle.slice(0, minIdx), minValue];
        // Deduplicate
        const key = normalized.join('->');
        if (!cycles.some((c) => c.join('->') === key)) {
          cycles.push(normalized);
        }
      }
    }

    recStack.delete(node);
    path.pop();
  }

  for (const token of graph.keys()) {
    if (!visited.has(token)) {
      dfs(token, []);
    }
  }

  return cycles;
}

/**
 * Get impact radius for a token: how many components would be affected
 * if this token's value changed.
 */
export function getTokenImpact(
  graph: ImpactGraph,
  token: string,
): { components: string[]; count: number } {
  const ruleIds = graph.tokenToRules[token] ?? [];
  const componentIds = new Set<string>();

  for (const ruleId of ruleIds) {
    const components = graph.ruleToComponents[ruleId] ?? [];
    for (const compId of components) {
      componentIds.add(compId);
    }
  }

  return {
    components: [...componentIds].sort(),
    count: componentIds.size,
  };
}

/**
 * Get all tokens a component depends on (direct + transitive via rules).
 */
export function getComponentDependencies(graph: ImpactGraph, componentId: string): string[] {
  return [...(graph.componentToTokens[componentId] ?? [])].sort();
}
