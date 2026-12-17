import { h } from 'preact';
import { useMemo } from 'preact/hooks';
import type { Manifest } from '../schema/manifest.js';
import type { StyleIndex } from '../schema/styles.js';
import type { ImpactGraph } from '@snoopui/core/rules/impact.js';

interface ImpactViewProps {
  manifest: Manifest | null;
  styleIndex: StyleIndex | null;
}

export function ImpactView({ manifest, styleIndex }: ImpactViewProps) {
  const impactGraph = useMemo(() => {
    if (!manifest || !styleIndex) return null;
    
    const tokenToRules: Record<string, string[]> = {};
    const ruleToComponents: Record<string, string[]> = {};
    const componentToTokens: Record<string, string[]> = {};

    // Build token -> rules mapping
    for (const rule of styleIndex.rules) {
      for (const declaration of rule.declarations) {
        const tokenMatches = declaration.value.matchAll(/var\((--[\w-]+)\)/g);
        for (const match of tokenMatches) {
          const token = match[1];
          if (!token) continue;
          const ruleSet = tokenToRules[token] ?? new Set();
          ruleSet.add(rule.id);
          tokenToRules[token] = [...ruleSet];
        }
      }
    }

    // Build rule -> components mapping
    for (const rule of styleIndex.rules) {
      const componentIds = new Set<string>();
      
      if (rule.module) {
        const componentName = rule.selector.match(/^\.(\w+)_/)?.[1];
        if (componentName) {
          const component = manifest.nodes.find((n) => n.name === componentName);
          if (component) componentIds.add(component.id);
        }
      } else {
        for (const node of manifest.nodes) {
          if (node.loc && rule.selector.includes(node.name)) {
            componentIds.add(node.id);
          }
        }
      }

      // Add transitive users via usageMap
      for (const componentId of componentIds) {
        const transitive = manifest.usageMap?.[componentId] ?? [];
        for (const userId of transitive) {
          componentIds.add(userId);
        }
      }

      if (componentIds.size > 0) {
        ruleToComponents[rule.id] = [...componentIds];
      }
    }

    // Build component -> tokens mapping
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
        tokenSet.add(compId);
        componentToTokens[compId] = [...tokenSet];
      }
    }

    // Detect circular tokens
    const circularTokens: string[][] = [];
    const graph = new Map<string, string[]>();
    for (const [token, value] of Object.entries(manifest.tokens)) {
      const refs = value.matchAll(/var\((--[\w-]+)\)/g);
      const deps = [...refs].map((m) => m[1]).filter(Boolean);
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
          const cycleStart = path.indexOf(neighbor);
          const cycle = path.slice(cycleStart);
          cycle.push(neighbor);
          let minIdx = 0;
          for (let i = 1; i < cycle.length; i++) {
            if (cycle[i] < cycle[minIdx]) minIdx = i;
          }
          const minValue = cycle[minIdx]!;
          const normalized = [...cycle.slice(minIdx), ...cycle.slice(0, minIdx), minValue];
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
      if (!visited.has(token)) dfs(token, []);
    }

    // Unused tokens
    const referencedTokens = new Set(Object.keys(tokenToRules));
    const definedTokens = new Set(Object.keys(manifest.tokens));
    const unusedTokens = [...definedTokens].filter((t) => !referencedTokens.has(t));

    return {
      tokenToRules,
      ruleToComponents,
      componentToTokens: Object.fromEntries(
        Object.entries(componentToTokens).map(([k, v]) => [k, [...v]])
      ),
      circularTokens: cycles,
      unusedTokens,
    };
  }, [manifest]);

  if (!manifest || !styleIndex) {
    return <section class="impact-view"><p class="muted-note">No manifest or style index available.</p></section>;
  }

  return (
    <section class="impact-view">
      <header class="impact-header">
        <h2>Token Impact Graph</h2>
        <p class="impact-description">
          Token → Rules → Components dependency graph. Shows which tokens affect which components.
        </p>
      </header>

      <div class="impact-tabs" role="tablist">
        {(['tokens', 'components', 'circular'] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            class={`impact-tab ${id === 'tokens' ? 'is-active' : ''}`}
            onClick={() => {}}
          >
            {label}
          </button>
        ))}
      </div>

      <div class="impact-content">
        <div class="impact-section">
          <h3>Tokens → Rules → Components</h3>
          <p class="muted-note">Token dependency graph visualization coming soon.</p>
          <div class="impact-stats">
            <span>Tokens: {Object.keys(manifest.tokens).length}</span>
            <span>Rules: {styleIndex?.rules.length ?? 0}</span>
            <span>Components: {manifest.nodes.length}</span>
          </div>
        </div>

        <div class="impact-section">
          <h3>Circular Tokens</h3>
          <p class="muted-note">Circular token detection coming soon.</p>
        </div>

        <div class="impact-section">
          <h3>Unused Tokens</h3>
          <p class="muted-note">Unused token detection coming soon.</p>
        </div>
      </div>
    </section>
  );
}