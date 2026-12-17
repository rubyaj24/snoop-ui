import { h } from 'preact';
import { useState } from 'preact/hooks';
import type { Manifest } from '@snoopui/core/schema/manifest.js';

interface DiffResult {
  tokens: { added: Array<{ token: string; to: string }>; removed: Array<{ token: string; from: string }>; changed: Array<{ token: string; from: string; to: string }> };
  components: { added: Array<{ id: string; name: string; file: string }>; removed: Array<{ id: string; name: string; file: string }>; renamed: Array<{ id: string; name: string; file: string; from: { name: string; file: string }; to: { name: string; file: string } }> };
  edges: { added: Array<{ from: string; to: string; relation: string }>; removed: Array<{ from: string; to: string; relation: string }> };
  deadComponents: { added: string[]; removed: string[] };
  unusedExports: { added: string[]; removed: string[] };
  usageMap: { added: Record<string, string[]>; removed: Record<string, string[]>; changed: Record<string, { from: string[]; to: string[] }> };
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
  const componentRenamed: Array<{ id: string; name: string; file: string; from: { name: string; file: string }; to: { name: string; file: string } }> = [];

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

  const fromEdges = new Set(fromManifest.edges.map((e) => `${e.from}|${e.to}|${e.relation}`));
  const toEdges = new Set(toManifest.edges.map((e) => `${e.from}|${e.to}|${e.relation}`));

  const edgeAdded: Array<{ from: string; to: string; relation: string }> = [];
  const edgeRemoved: Array<{ from: string; to: string; relation: string }> = [];

  for (const edge of fromManifest.edges) {
    const key = `${edge.from}|${edge.to}|${edge.relation}`;
    if (!toEdges.has(key)) {
      edgeRemoved.push({ from: edge.from, to: edge.to, relation: edge.relation });
    }
  }

  for (const edge of toManifest.edges) {
    const key = `${edge.from}|${edge.to}|${edge.relation}`;
    if (!fromEdges.has(key)) {
      edgeAdded.push({ from: edge.from, to: edge.to, relation: edge.relation });
    }
  }

  const fromDead = new Set(fromManifest.deadComponents.map((d) => d.id));
  const toDead = new Set(toManifest.deadComponents.map((d) => d.id));

  const deadAdded = [...toDead].filter((id) => !fromDead.has(id));
  const deadRemoved = [...fromDead].filter((id) => !toDead.has(id));

  const fromUnused = new Set(fromManifest.unusedExports.map((e) => `${e.file}:${e.exportName}`));
  const toUnused = new Set(toManifest.unusedExports.map((e) => `${e.file}:${e.exportName}`));

  const unusedAdded = [...toUnused].filter((id) => !fromUnused.has(id));
  const unusedRemoved = [...fromUnused].filter((id) => !toUnused.has(id));

  const fromUsageMap = new Map(Object.entries(fromManifest.usageMap ?? {}));
  const toUsageMap = new Map(Object.entries(toManifest.usageMap ?? {}));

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

export function DiffPage({ manifest, onBack }: DiffPageProps) {
  const [fromManifest, setFromManifest] = useState<Manifest | null>(null);
  const [diff, setDiff] = useState<ReturnType<typeof diffManifests> | null>(null);
  const [showMarkdown, setShowMarkdown] = useState(false);

  const handleFromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
            <button type="button" class="btn btn-ghost" onClick={onBack}>← Back</button>
            <h1>Snapshot Diff</h1>
          </header>
          <p class="muted-note">No current manifest available.</p>
        </section>
      </>
    );
  }

  return (
    <>
      <section class="diff-page">
        <header class="diff-header">
          <button type="button" class="btn btn-ghost" onClick={handleBack}>← Back to Inspector</button>
          <h1>Snapshot Diff</h1>
        </header>

        {!diff ? (
          <div class="diff-setup">
            <div class="diff-setup-section">
              <h3>Compare with Baseline</h3>
              <p class="muted-note">Load a baseline manifest (from <code>snoop scan --out</code>) to compare against the current scan.</p>
              <input
                type="file"
                accept=".json"
                onChange={handleFromFile}
                class="diff-file-input"
              />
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
              <button
                type="button"
                class={`btn ${showMarkdown ? 'is-active' : ''}`}
                onClick={() => setShowMarkdown(false)}
              >
                Visual
              </button>
              <button
                type="button"
                class={`btn ${!showMarkdown ? 'is-active' : ''}`}
                onClick={() => setShowMarkdown(true)}
              >
                Markdown
              </button>
              <button type="button" class="btn" onClick={() => setDiff(null)}>
                New Comparison
              </button>
            </div>

            {showMarkdown ? (
              <pre class="diff-markdown">TODO</pre>
            ) : (
              <div class="diff-visual">
                <p class="muted-note">Visual diff coming soon...</p>
              </div>
            )}
          </div>
        )}

      </section>
    </>
    );
  }
