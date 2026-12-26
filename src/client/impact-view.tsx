import { useMemo, useState } from 'preact/hooks';
import type { Manifest } from '@snoopui/core/schema/manifest.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';

interface ImpactViewProps {
  manifest: Manifest | null;
  styleIndex: StyleIndex | null;
}

interface ImpactGraph {
  tokenToRules: Record<string, string[]>;
  ruleToComponents: Record<string, string[]>;
  componentToTokens: Record<string, string[]>;
  circularTokens: string[][];
  unusedTokens: string[];
}

interface TokenNode {
  token: string;
  ruleCount: number;
  componentCount: number;
  isCircular: boolean;
  isUnused: boolean;
}

interface ComponentNode {
  id: string;
  name: string;
  file: string;
  tokenCount: number;
  ruleCount: number;
}

export function ImpactView({ manifest, styleIndex }: ImpactViewProps) {
  const [activeTab, setActiveTab] = useState<'tokens' | 'components' | 'circular' | 'unused'>(
    'tokens',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedToken, setSelectedToken] = useState<string | null>(null);

  const impactGraph = useMemo((): ImpactGraph | null => {
    if (!manifest || !styleIndex) return null;

    const tokenToRules: Record<string, Set<string>> = {};
    const ruleToComponents: Record<string, Set<string>> = {};
    const componentToTokens: Record<string, Set<string>> = {};

    // Build token -> rules mapping
    for (const rule of styleIndex.rules) {
      for (const declaration of rule.declarations) {
        const tokenMatches = declaration.value.matchAll(/var\((--[\w-]+)\)/g);
        for (const match of tokenMatches) {
          const token = match[1];
          if (!token) continue;
          const ruleSet = tokenToRules[token] ?? new Set();
          ruleSet.add(rule.id);
          tokenToRules[token] = ruleSet;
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
        ruleToComponents[rule.id] = componentIds;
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
        tokenSet.add(token);
        componentToTokens[compId] = tokenSet;
      }
    }

    // Detect circular tokens
    const graph = new Map<string, string[]>();
    for (const [token, value] of Object.entries(manifest.tokens)) {
      const refs = value.matchAll(/var\((--[\w-]+)\)/g);
      const deps = [...refs].map((m) => m[1]).filter((dep): dep is string => Boolean(dep));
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
            if ((cycle[i] as string) < (cycle[minIdx] as string)) minIdx = i;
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
      tokenToRules: Object.fromEntries(Object.entries(tokenToRules).map(([k, v]) => [k, [...v]])),
      ruleToComponents: Object.fromEntries(
        Object.entries(ruleToComponents).map(([k, v]) => [k, [...v]]),
      ),
      componentToTokens: Object.fromEntries(
        Object.entries(componentToTokens).map(([k, v]) => [k, [...v]]),
      ),
      circularTokens: cycles,
      unusedTokens,
    };
  }, [manifest, styleIndex]);

  if (!manifest || !styleIndex) {
    return (
      <section class="impact-view">
        <p class="muted-note">No manifest or style index available.</p>
      </section>
    );
  }

  const tokenNodes: TokenNode[] = useMemo(() => {
    if (!impactGraph) return [];
    return Object.entries(impactGraph.tokenToRules).map(([token, rules]) => {
      const componentIds = new Set<string>();
      for (const ruleId of rules) {
        const comps = impactGraph.ruleToComponents[ruleId] ?? [];
        for (const compId of comps) componentIds.add(compId);
      }
      return {
        token,
        ruleCount: rules.length,
        componentCount: componentIds.size,
        isCircular: impactGraph.circularTokens.some((cycle) => cycle.includes(token)),
        isUnused: impactGraph.unusedTokens.includes(token),
      };
    });
  }, [impactGraph]);

  const componentNodes: ComponentNode[] = useMemo(() => {
    if (!impactGraph) return [];
    return Object.entries(impactGraph.componentToTokens)
      .map(([compId, tokens]) => {
        const component = manifest.nodes.find((n) => n.id === compId);
        if (!component) return null;
        const ruleIds = new Set<string>();
        for (const token of tokens) {
          const rules = impactGraph.tokenToRules[token] ?? [];
          for (const ruleId of rules) ruleIds.add(ruleId);
        }
        return {
          id: compId,
          name: component.name,
          file: component.file,
          tokenCount: tokens.length,
          ruleCount: ruleIds.size,
        };
      })
      .filter(Boolean) as ComponentNode[];
  }, [impactGraph, manifest]);

  const filteredTokens = tokenNodes
    .filter((t) => t.token.toLowerCase().includes(searchQuery.toLowerCase()))
    .sort((a, b) => b.componentCount - a.componentCount);

  const filteredComponents = componentNodes
    .filter(
      (c) =>
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.file.toLowerCase().includes(searchQuery.toLowerCase()),
    )
    .sort((a, b) => b.tokenCount - a.tokenCount);

  return (
    <section class="impact-view">
      <header class="impact-header">
        <h2>Token Impact Graph</h2>
        <p class="impact-description">
          Token → Rules → Components dependency graph. Shows which tokens affect which components.
        </p>
      </header>

      <div class="impact-toolbar">
        <input
          type="text"
          class="impact-search"
          placeholder="Filter tokens, components..."
          value={searchQuery}
          onChange={(e) => setSearchQuery((e.target as HTMLInputElement).value)}
        />
        <div class="impact-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class={`impact-tab ${activeTab === 'tokens' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('tokens')}
          >
            Tokens ({tokenNodes.length})
          </button>
          <button
            type="button"
            role="tab"
            class={`impact-tab ${activeTab === 'components' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('components')}
          >
            Components ({componentNodes.length})
          </button>
          <button
            type="button"
            role="tab"
            class={`impact-tab ${activeTab === 'circular' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('circular')}
          >
            Circular ({impactGraph?.circularTokens.length ?? 0})
          </button>
          <button
            type="button"
            role="tab"
            class={`impact-tab ${activeTab === 'unused' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('unused')}
          >
            Unused ({impactGraph?.unusedTokens.length ?? 0})
          </button>
        </div>
      </div>

      <div class="impact-content">
        {activeTab === 'tokens' && (
          <div class="impact-section">
            <h3>Tokens → Rules → Components</h3>
            {filteredTokens.length === 0 ? (
              <p class="muted-note">No tokens match filter.</p>
            ) : (
              <div class="impact-token-list">
                {filteredTokens.map((tokenNode) => (
                  <details
                    key={tokenNode.token}
                    class={`impact-token-row ${tokenNode.isCircular ? 'is-circular' : ''} ${tokenNode.isUnused ? 'is-unused' : ''}`}
                    open={selectedToken === tokenNode.token}
                    onToggle={() =>
                      setSelectedToken(selectedToken === tokenNode.token ? null : tokenNode.token)
                    }
                  >
                    <summary class="impact-token-summary">
                      <span class="impact-token-name">
                        <code>{tokenNode.token}</code>
                        {tokenNode.isCircular && (
                          <span class="impact-badge circular">circular</span>
                        )}
                        {tokenNode.isUnused && <span class="impact-badge unused">unused</span>}
                      </span>
                      <span class="impact-token-stats">
                        <span>
                          {tokenNode.ruleCount} rule{tokenNode.ruleCount !== 1 ? 's' : ''}
                        </span>
                        <span>
                          {tokenNode.componentCount} component
                          {tokenNode.componentCount !== 1 ? 's' : ''}
                        </span>
                      </span>
                      <span class="chevron">▼</span>
                    </summary>
                    <div class="impact-token-detail">
                      <div class="impact-token-rules">
                        <h4>Rules using this token</h4>
                        {impactGraph &&
                          impactGraph.tokenToRules[tokenNode.token]?.map((ruleId) => {
                            const rule = styleIndex.rules.find((r) => r.id === ruleId);
                            const components = impactGraph.ruleToComponents[ruleId] ?? [];
                            return (
                              <div key={ruleId} class="impact-rule-item">
                                <code class="impact-rule-selector">{rule?.selector ?? ruleId}</code>
                                <span class="impact-rule-components">
                                  {components.length} component{components.length !== 1 ? 's' : ''}
                                  {components.length > 0 && (
                                    <details>
                                      <summary>show</summary>
                                      <ul class="impact-component-list">
                                        {components.map((compId) => {
                                          const comp = manifest.nodes.find((n) => n.id === compId);
                                          return comp ? (
                                            <li key={compId}>
                                              <code>{comp.name}</code>{' '}
                                              <span class="muted">({comp.file})</span>
                                            </li>
                                          ) : null;
                                        })}
                                      </ul>
                                    </details>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'components' && (
          <div class="impact-section">
            <h3>Components → Tokens → Rules</h3>
            {filteredComponents.length === 0 ? (
              <p class="muted-note">No components match filter.</p>
            ) : (
              <div class="impact-component-list-view">
                {filteredComponents.map((comp) => (
                  <details key={comp.id} class="impact-component-row">
                    <summary class="impact-component-summary">
                      <span class="impact-component-name">
                        <code>{comp.name}</code>
                      </span>
                      <span class="impact-component-file">{comp.file}</span>
                      <span class="impact-component-stats">
                        <span>
                          {comp.tokenCount} token{comp.tokenCount !== 1 ? 's' : ''}
                        </span>
                        <span>
                          {comp.ruleCount} rule{comp.ruleCount !== 1 ? 's' : ''}
                        </span>
                      </span>
                      <span class="chevron">▼</span>
                    </summary>
                    <div class="impact-component-detail">
                      {impactGraph &&
                        impactGraph.componentToTokens[comp.id]?.map((token) => (
                          <div key={token} class="impact-token-in-component">
                            <code>{token}</code>
                            <span class="impact-token-rules-count">
                              {impactGraph.tokenToRules[token]?.length ?? 0} rule
                              {impactGraph.tokenToRules[token]?.length !== 1 ? 's' : ''}
                            </span>
                          </div>
                        ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'circular' && (
          <div class="impact-section">
            <h3>Circular Token Dependencies</h3>
            {impactGraph?.circularTokens.length === 0 ? (
              <p class="muted-note success">No circular token dependencies found.</p>
            ) : (
              <div class="impact-circular-list">
                {impactGraph!.circularTokens.map((cycle, idx) => (
                  <div key={idx} class="impact-circular-item">
                    <div class="impact-circular-path">
                      {cycle.map((token, i) => (
                        <span
                          key={i}
                          class={`impact-circular-token ${i === cycle.length - 1 ? 'repeat' : ''}`}
                        >
                          <code>{token}</code>
                          {i < cycle.length - 1 && <span class="arrow">→</span>}
                        </span>
                      ))}
                    </div>
                    <span class="impact-circular-length">{cycle.length - 1} tokens in cycle</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'unused' && (
          <div class="impact-section">
            <h3>Unused Tokens</h3>
            {impactGraph?.unusedTokens.length === 0 ? (
              <p class="muted-note success">No unused tokens. All defined tokens are referenced.</p>
            ) : (
              <ul class="impact-unused-list">
                {impactGraph!.unusedTokens.map((token) => (
                  <li key={token} class="impact-unused-item">
                    <code>{token}</code>
                    <span class="impact-unused-value">{manifest.tokens[token]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <footer class="impact-stats-footer">
        <span>Tokens: {Object.keys(manifest.tokens).length}</span>
        <span>Rules: {styleIndex?.rules.length ?? 0}</span>
        <span>Components: {manifest.nodes.length}</span>
        <span>Edges: {manifest.edges.length}</span>
      </footer>
    </section>
  );
}
