import { Fragment, type ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { Manifest } from '@snoopui/core/schema/manifest.js';

interface DiffResult {
  tokens: {
    added: Array<{ token: string; to: string }>;
    removed: Array<{ token: string; from: string }>;
    changed: Array<{ token: string; from: string; to: string }>;
  };
  components: {
    added: Array<{ id: string; name: string; file: string }>;
    removed: Array<{ id: string; name: string; file: string }>;
    renamed: Array<{
      id: string;
      name: string;
      file: string;
      from: { name: string; file: string };
      to: { name: string; file: string };
    }>;
  };
  edges: {
    added: Array<{ from: string; to: string; relation: string }>;
    removed: Array<{ from: string; to: string; relation: string }>;
  };
  deadComponents: { added: string[]; removed: string[] };
  unusedExports: { added: string[]; removed: string[] };
  usageMap: {
    added: Record<string, string[]>;
    removed: Record<string, string[]>;
    changed: Record<string, { from: string[]; to: string[] }>;
  };
}

function formatDiffMarkdown(diff: DiffResult): string {
  const lines: string[] = [];
  lines.push('# Manifest Diff');
  lines.push('');

  if (diff.tokens.added.length > 0) {
    lines.push('## Tokens Added');
    for (const t of diff.tokens.added) {
      lines.push(`- \`${t.token}\` = \`${t.to}\``);
    }
    lines.push('');
  }

  if (diff.tokens.removed.length > 0) {
    lines.push('## Tokens Removed');
    for (const t of diff.tokens.removed) {
      lines.push(`- \`${t.token}\` = \`${t.from}\``);
    }
    lines.push('');
  }

  if (diff.tokens.changed.length > 0) {
    lines.push('## Tokens Changed');
    for (const t of diff.tokens.changed) {
      lines.push(`- \`${t.token}\`: \`${t.from}\` → \`${t.to}\``);
    }
    lines.push('');
  }

  if (diff.components.added.length > 0) {
    lines.push('## Components Added');
    for (const c of diff.components.added) {
      lines.push(`- \`${c.name}\` (\`${c.file}\`)`);
    }
    lines.push('');
  }

  if (diff.components.removed.length > 0) {
    lines.push('## Components Removed');
    for (const c of diff.components.removed) {
      lines.push(`- \`${c.name}\` (\`${c.file}\`)`);
    }
    lines.push('');
  }

  if (diff.components.renamed.length > 0) {
    lines.push('## Components Renamed');
    for (const c of diff.components.renamed) {
      lines.push(`- \`${c.from?.name}\` → \`${c.to?.name}\` (\`${c.file}\`)`);
    }
    lines.push('');
  }

  if (diff.usageMap.added && Object.keys(diff.usageMap.added).length > 0) {
    lines.push('## Usage Map Added');
    for (const [target, renderers] of Object.entries(diff.usageMap.added)) {
      lines.push(`- \`${target}\`: ${renderers.join(', ')}`);
    }
    lines.push('');
  }

  if (diff.deadComponents.added.length > 0) {
    lines.push('## Dead Components Added');
    for (const id of diff.deadComponents.added) {
      lines.push(`- \`${id}\``);
    }
    lines.push('');
  }

  if (diff.unusedExports.added.length > 0) {
    lines.push('## Unused Exports Added');
    for (const id of diff.unusedExports.added) {
      lines.push(`- \`${id}\``);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function diffManifests(from: Manifest, to: Manifest): DiffResult {
  const fromTokens = new Map(Object.entries(from.tokens));
  const toTokens = new Map(Object.entries(to.tokens));

  const tokenAdded: Array<{ token: string; to: string }> = [];
  const tokenRemoved: Array<{ token: string; from: string }> = [];
  const tokenChanged: Array<{ token: string; from: string; to: string }> = [];

  for (const [token, value] of toTokens) {
    if (!fromTokens.has(token)) {
      tokenAdded.push({ token, to: value });
    } else if (fromTokens.get(token) !== value) {
      tokenChanged.push({ token, from: fromTokens.get(token)!, to: value });
    }
  }

  for (const [token, value] of fromTokens) {
    if (!toTokens.has(token)) {
      tokenRemoved.push({ token, from: value });
    }
  }

  const fromComponents = new Map(from.nodes.map((n) => [n.id, n]));
  const toComponents = new Map(to.nodes.map((n) => [n.id, n]));

  const componentAdded: Array<{ id: string; name: string; file: string }> = [];
  const componentRemoved: Array<{ id: string; name: string; file: string }> = [];
  const componentRenamed: Array<{
    id: string;
    name: string;
    file: string;
    from: { name: string; file: string };
    to: { name: string; file: string };
  }> = [];

  for (const [id, node] of toComponents) {
    if (!fromComponents.has(id)) {
      componentAdded.push({ id, name: node.name, file: node.file });
    }
  }

  for (const [id, node] of fromComponents) {
    if (!toComponents.has(id)) {
      componentRemoved.push({ id, name: node.name, file: node.file });
    } else {
      const fromNode = fromComponents.get(id)!;
      const toNode = toComponents.get(id)!;
      if (fromNode.name !== toNode.name || fromNode.file !== toNode.file) {
        componentRenamed.push({
          id,
          name: toNode.name,
          file: toNode.file,
          from: { name: fromNode.name, file: fromNode.file },
          to: { name: toNode.name, file: toNode.file },
        });
      }
    }
  }

  const fromEdges = new Set(from.edges.map((e) => `${e.from}|${e.to}|${e.relation}`));
  const toEdges = new Set(to.edges.map((e) => `${e.from}|${e.to}|${e.relation}`));

  const edgeAdded: Array<{ from: string; to: string; relation: string }> = [];
  const edgeRemoved: Array<{ from: string; to: string; relation: string }> = [];

  for (const edge of from.edges) {
    const key = `${edge.from}|${edge.to}|${edge.relation}`;
    if (!toEdges.has(key)) {
      edgeRemoved.push({ from: edge.from, to: edge.to, relation: edge.relation });
    }
  }

  for (const edge of to.edges) {
    const key = `${edge.from}|${edge.to}|${edge.relation}`;
    if (!fromEdges.has(key)) {
      edgeAdded.push({ from: edge.from, to: edge.to, relation: edge.relation });
    }
  }

  const fromDead = new Set(from.deadComponents.map((d) => d.id));
  const toDead = new Set(to.deadComponents.map((d) => d.id));

  const deadAdded = [...toDead].filter((id) => !fromDead.has(id));
  const deadRemoved = [...fromDead].filter((id) => !toDead.has(id));

  const fromUnused = new Set(from.unusedExports.map((e) => `${e.file}:${e.exportName}`));
  const toUnused = new Set(to.unusedExports.map((e) => `${e.file}:${e.exportName}`));

  const unusedAdded = [...toUnused].filter((id) => !fromUnused.has(id));
  const unusedRemoved = [...fromUnused].filter((id) => !toUnused.has(id));

  const fromUsageMap = new Map(Object.entries(from.usageMap ?? {}));
  const toUsageMap = new Map(Object.entries(to.usageMap ?? {}));

  const usageAdded: Record<string, string[]> = {};
  const usageRemoved: Record<string, string[]> = {};
  const usageChanged: Record<string, { from: string[]; to: string[] }> = {};

  for (const [target, renderers] of toUsageMap) {
    if (!fromUsageMap.has(target)) {
      usageAdded[target] = renderers;
    } else {
      const fromRenderers = new Set(fromUsageMap.get(target)!);
      const toRenderers = new Set(renderers);
      const added = [...toRenderers].filter((r) => !fromRenderers.has(r));
      const removed = [...fromRenderers].filter((r) => !toRenderers.has(r));
      if (added.length > 0 || removed.length > 0) {
        usageChanged[target] = { from: [...fromRenderers], to: [...toRenderers] };
      }
    }
  }

  for (const [target, renderers] of fromUsageMap) {
    if (!toUsageMap.has(target)) {
      usageRemoved[target] = renderers;
    }
  }

  return {
    tokens: { added: tokenAdded, removed: tokenRemoved, changed: tokenChanged },
    components: { added: componentAdded, removed: componentRemoved, renamed: componentRenamed },
    edges: { added: edgeAdded, removed: edgeRemoved },
    deadComponents: { added: deadAdded, removed: deadRemoved },
    unusedExports: { added: unusedAdded, removed: unusedRemoved },
    usageMap: { added: usageAdded, removed: usageRemoved, changed: usageChanged },
  };
}

interface DiffPageProps {
  manifest: Manifest | null;
  onBack: () => void;
}

type DiffViewMode = 'visual' | 'markdown';
type DiffCategory = 'all' | 'tokens' | 'components' | 'edges' | 'dead' | 'unused' | 'usage';

function DiffCategoryButton({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: ComponentChildren;
  count: number;
}) {
  return (
    <button
      type="button"
      class={`diff-category-btn ${active ? 'is-active' : ''} ${count > 0 ? 'has-changes' : ''}`}
      onClick={onClick}
    >
      {children}
      {count > 0 && <span class="diff-category-count">{count}</span>}
    </button>
  );
}

function DiffSection<T>({
  title,
  items,
  renderItem,
}: {
  title: string;
  items: T[];
  renderItem: (item: T) => ComponentChildren;
  emptyMessage: string;
}) {
  if (items.length === 0) return null;
  return (
    <section class="diff-section">
      <h3>{title}</h3>
      <ul class="diff-list">
        {items.map((item, idx) => (
          <li key={idx} class="diff-item">
            {renderItem(item)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DiffPage({ manifest, onBack }: DiffPageProps) {
  const [fromManifest, setFromManifest] = useState<Manifest | null>(null);
  const [diff, setDiff] = useState<ReturnType<typeof diffManifests> | null>(null);
  const [viewMode, setViewMode] = useState<DiffViewMode>('visual');
  const [activeCategory, setActiveCategory] = useState<DiffCategory>('all');

  const handleFromFile = (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target?.result as string);
        setFromManifest(parsed);
      } catch {
        alert('Invalid manifest JSON');
      }
    };
    reader.readAsText(file);
  };

  const handleDiff = () => {
    if (!fromManifest || !manifest) return;
    const diff = diffManifests(fromManifest, manifest);
    setDiff(diff);
    setActiveCategory('all');
  };

  const handleBack = () => {
    onBack();
    setFromManifest(null);
    setDiff(null);
  };

  if (!manifest) {
    return (
      <>
        <section class="diff-page">
          <header class="diff-header">
            <button type="button" class="btn btn-ghost" onClick={onBack}>
              ← Back
            </button>
            <h1>Snapshot Diff</h1>
          </header>
          <p class="muted-note">No current manifest available.</p>
        </section>
      </>
    );
  }

  const categoryCounts = diff
    ? {
        tokens: diff.tokens.added.length + diff.tokens.removed.length + diff.tokens.changed.length,
        components:
          diff.components.added.length +
          diff.components.removed.length +
          diff.components.renamed.length,
        edges: diff.edges.added.length + diff.edges.removed.length,
        dead: diff.deadComponents.added.length + diff.deadComponents.removed.length,
        unused: diff.unusedExports.added.length + diff.unusedExports.removed.length,
        usage:
          Object.keys(diff.usageMap.added).length +
          Object.keys(diff.usageMap.removed).length +
          Object.keys(diff.usageMap.changed).length,
      }
    : { tokens: 0, components: 0, edges: 0, dead: 0, unused: 0, usage: 0 };

  const totalChanges = Object.values(categoryCounts).reduce((a, b) => a + b, 0);

  return (
    <>
      <section class="diff-page">
        <header class="diff-header">
          <button type="button" class="btn btn-ghost" onClick={handleBack}>
            ← Back to Inspector
          </button>
          <h1>Snapshot Diff</h1>
        </header>

        {!diff ? (
          <div class="diff-setup">
            <div class="diff-setup-section">
              <h3>Compare with Baseline</h3>
              <p class="muted-note">
                Load a baseline manifest (from <code>snoop scan --out</code>) to compare against the
                current scan.
              </p>
              <input type="file" accept=".json" onChange={handleFromFile} class="diff-file-input" />
              {fromManifest && (
                <button type="button" class="btn" onClick={handleDiff}>
                  Run Diff
                </button>
              )}
            </div>

            <div class="diff-setup-section">
              <h3>Current Manifest</h3>
              <div class="diff-stats">
                <span>{manifest.nodes.length} components</span>
                <span>{Object.keys(manifest.tokens).length} tokens</span>
                <span>{manifest.edges.length} edges</span>
                <span>{manifest.errors.length} errors</span>
              </div>
            </div>
          </div>
        ) : (
          <div class="diff-results">
            <div class="diff-toolbar">
              <div class="diff-mode-toggle">
                <button
                  type="button"
                  class={`btn ${viewMode === 'visual' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('visual')}
                >
                  Visual
                </button>
                <button
                  type="button"
                  class={`btn ${viewMode === 'markdown' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('markdown')}
                >
                  Markdown
                </button>
              </div>
              <div class="diff-category-filter" role="tablist">
                <DiffCategoryButton
                  active={activeCategory === 'all'}
                  onClick={() => setActiveCategory('all')}
                  children="All"
                  count={totalChanges}
                />
                <DiffCategoryButton
                  active={activeCategory === 'tokens'}
                  onClick={() => setActiveCategory('tokens')}
                  children="Tokens"
                  count={categoryCounts.tokens}
                />
                <DiffCategoryButton
                  active={activeCategory === 'components'}
                  onClick={() => setActiveCategory('components')}
                  children="Components"
                  count={categoryCounts.components}
                />
                <DiffCategoryButton
                  active={activeCategory === 'edges'}
                  onClick={() => setActiveCategory('edges')}
                  children="Edges"
                  count={categoryCounts.edges}
                />
                <DiffCategoryButton
                  active={activeCategory === 'dead'}
                  onClick={() => setActiveCategory('dead')}
                  children="Dead"
                  count={categoryCounts.dead}
                />
                <DiffCategoryButton
                  active={activeCategory === 'unused'}
                  onClick={() => setActiveCategory('unused')}
                  children="Unused"
                  count={categoryCounts.unused}
                />
                <DiffCategoryButton
                  active={activeCategory === 'usage'}
                  onClick={() => setActiveCategory('usage')}
                  children="Usage"
                  count={categoryCounts.usage}
                />
              </div>
              <button type="button" class="btn" onClick={() => setDiff(null)}>
                New Comparison
              </button>
            </div>

            {viewMode === 'markdown' ? (
              <pre class="diff-markdown">{formatDiffMarkdown(diff)}</pre>
            ) : (
              <div class="diff-visual">
                {totalChanges === 0 ? (
                  <div class="diff-empty">
                    <span class="diff-empty-icon">✓</span>
                    <p>No differences found between the two manifests.</p>
                  </div>
                ) : (
                  <>
                    {(activeCategory === 'all' || activeCategory === 'tokens') && (
                      <>
                        <DiffSection
                          title="Tokens Added"
                          items={diff.tokens.added}
                          renderItem={(t) => (
                            <span class="diff-token diff-added">
                              <code>{t.token}</code> = <code>{t.to}</code>
                            </span>
                          )}
                          emptyMessage="No tokens added"
                        />
                        <DiffSection
                          title="Tokens Removed"
                          items={diff.tokens.removed}
                          renderItem={(t) => (
                            <span class="diff-token diff-removed">
                              <code>{t.token}</code> = <code>{t.from}</code>
                            </span>
                          )}
                          emptyMessage="No tokens removed"
                        />
                        <DiffSection
                          title="Tokens Changed"
                          items={diff.tokens.changed}
                          renderItem={(t) => (
                            <span class="diff-token diff-changed">
                              <code>{t.token}</code>: <code class="diff-from">{t.from}</code> →{' '}
                              <code class="diff-to">{t.to}</code>
                            </span>
                          )}
                          emptyMessage="No tokens changed"
                        />
                      </>
                    )}

                    {(activeCategory === 'all' || activeCategory === 'components') && (
                      <>
                        <DiffSection
                          title="Components Added"
                          items={diff.components.added}
                          renderItem={(c) => (
                            <span class="diff-component diff-added">
                              <code>{c.name}</code> <span class="muted">({c.file})</span>
                            </span>
                          )}
                          emptyMessage="No components added"
                        />
                        <DiffSection
                          title="Components Removed"
                          items={diff.components.removed}
                          renderItem={(c) => (
                            <span class="diff-component diff-removed">
                              <code>{c.name}</code> <span class="muted">({c.file})</span>
                            </span>
                          )}
                          emptyMessage="No components removed"
                        />
                        <DiffSection
                          title="Components Renamed"
                          items={diff.components.renamed}
                          renderItem={(c) => (
                            <span class="diff-component diff-changed">
                              <code>{c.from?.name}</code> → <code>{c.to?.name}</code>{' '}
                              <span class="muted">({c.file})</span>
                            </span>
                          )}
                          emptyMessage="No components renamed"
                        />
                      </>
                    )}

                    {(activeCategory === 'all' || activeCategory === 'edges') && (
                      <>
                        <DiffSection
                          title="Edges Added"
                          items={diff.edges.added}
                          renderItem={(e) => (
                            <span class="diff-edge diff-added">
                              <code>{e.from}</code> → <code>{e.to}</code>{' '}
                              <span class="muted">({e.relation})</span>
                            </span>
                          )}
                          emptyMessage="No edges added"
                        />
                        <DiffSection
                          title="Edges Removed"
                          items={diff.edges.removed}
                          renderItem={(e) => (
                            <span class="diff-edge diff-removed">
                              <code>{e.from}</code> → <code>{e.to}</code>{' '}
                              <span class="muted">({e.relation})</span>
                            </span>
                          )}
                          emptyMessage="No edges removed"
                        />
                      </>
                    )}

                    {(activeCategory === 'all' || activeCategory === 'dead') && (
                      <>
                        <DiffSection
                          title="Dead Components Added"
                          items={diff.deadComponents.added}
                          renderItem={(id) => (
                            <span class="diff-id diff-added">
                              <code>{id}</code>
                            </span>
                          )}
                          emptyMessage="No dead components added"
                        />
                        <DiffSection
                          title="Dead Components Removed"
                          items={diff.deadComponents.removed}
                          renderItem={(id) => (
                            <span class="diff-id diff-removed">
                              <code>{id}</code>
                            </span>
                          )}
                          emptyMessage="No dead components removed"
                        />
                      </>
                    )}

                    {(activeCategory === 'all' || activeCategory === 'unused') && (
                      <>
                        <DiffSection
                          title="Unused Exports Added"
                          items={diff.unusedExports.added}
                          renderItem={(id) => (
                            <span class="diff-id diff-added">
                              <code>{id}</code>
                            </span>
                          )}
                          emptyMessage="No unused exports added"
                        />
                        <DiffSection
                          title="Unused Exports Removed"
                          items={diff.unusedExports.removed}
                          renderItem={(id) => (
                            <span class="diff-id diff-removed">
                              <code>{id}</code>
                            </span>
                          )}
                          emptyMessage="No unused exports removed"
                        />
                      </>
                    )}

                    {(activeCategory === 'all' || activeCategory === 'usage') && (
                      <>
                        <DiffSection
                          title="Usage Map Added"
                          items={Object.entries(diff.usageMap.added)}
                          renderItem={([target, renderers]) => (
                            <span class="diff-usage diff-added">
                              <code>{target}</code> ← <CodeList items={renderers} />
                            </span>
                          )}
                          emptyMessage="No usage added"
                        />
                        <DiffSection
                          title="Usage Map Removed"
                          items={Object.entries(diff.usageMap.removed)}
                          renderItem={([target, renderers]) => (
                            <span class="diff-usage diff-removed">
                              <code>{target}</code> ← <CodeList items={renderers} />
                            </span>
                          )}
                          emptyMessage="No usage removed"
                        />
                        <DiffSection
                          title="Usage Map Changed"
                          items={Object.entries(diff.usageMap.changed)}
                          renderItem={(e: [string, { from: string[]; to: string[] }]) => (
                            <span class="diff-usage diff-changed">
                              <code>{e[0]}</code>: {e[1].from.join(', ')} → {e[1].to.join(', ')}
                            </span>
                          )}
                          emptyMessage="No usage changed"
                        />
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}

/** Inline list of identifiers as `<code>` elements separated by commas. */
function CodeList({ items }: { items: readonly string[] }) {
  return (
    <>
      {items.map((item, index) => (
        <Fragment key={item}>
          {index > 0 && ', '}
          <code>{item}</code>
        </Fragment>
      ))}
    </>
  );
}
