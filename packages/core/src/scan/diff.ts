import type { Manifest } from '../schema/manifest.js';
import type { DiagnosticsFile } from '../schema/diagnostics.js';

export interface TokenDiff {
  token: string;
  from: string | null;
  to: string | null;
  type: 'added' | 'removed' | 'changed';
}

export interface ComponentDiff {
  id: string;
  name: string;
  file: string;
  type: 'added' | 'removed' | 'renamed';
  from?: { name: string; file: string };
  to?: { name: string; file: string };
}

export interface EdgeDiff {
  from: string;
  to: string;
  relation: 'renders' | 'imports';
  type: 'added' | 'removed';
}

export interface RuleDiff {
  id: string;
  file: string;
  selector: string;
  type: 'added' | 'removed' | 'changed';
  from?: { selector: string; declarations: string[] };
  to?: { selector: string; declarations: string[] };
}

export interface DiagnosticDiff {
  fingerprint: string;
  code: string;
  severity: string;
  file: string;
  type: 'added' | 'removed' | 'changed';
  from?: { severity: string; message: string };
  to?: { severity: string; message: string };
}

export interface UsageMapDiff {
  added: Record<string, string[]>;
  removed: Record<string, string[]>;
  changed: Record<string, { from: string[]; to: string[] }>;
}

export interface DeadComponentDiff {
  added: string[];
  removed: string[];
}

export interface UnusedExportDiff {
  added: string[];
  removed: string[];
}

export interface DiffResult {
  from: string;
  to: string;
  tokens: {
    added: TokenDiff[];
    removed: TokenDiff[];
    changed: TokenDiff[];
  };
  components: {
    added: ComponentDiff[];
    removed: ComponentDiff[];
    renamed: ComponentDiff[];
  };
  edges: {
    added: EdgeDiff[];
    removed: EdgeDiff[];
  };
  rules: {
    added: RuleDiff[];
    removed: RuleDiff[];
    changed: RuleDiff[];
  };
  diagnostics: {
    added: DiagnosticDiff[];
    removed: DiagnosticDiff[];
    changed: DiagnosticDiff[];
  };
  usageMap: UsageMapDiff;
  deadComponents: DeadComponentDiff;
  unusedExports: UnusedExportDiff;
}

function _makeTokenKey(token: string): string {
  return token;
}

function _makeComponentKey(node: Manifest['nodes'][0]): string {
  return `${node.file}:${node.name}`;
}

function makeEdgeKey(edge: Manifest['edges'][0]): string {
  return `${edge.from}|${edge.to}|${edge.relation}`;
}

function _makeRuleKey(rule: { id: string; selector: string }): string {
  return rule.id;
}

function makeDiagnosticKey(d: {
  fingerprint: string;
  code: string;
  severity: string;
  file: string;
}): string {
  return `${d.fingerprint}|${d.code}|${d.severity}|${d.file}`;
}

export function diffManifests(from: Manifest, to: Manifest): DiffResult {
  // Tokens
  const fromTokens = new Map(Object.entries(from.tokens));
  const toTokens = new Map(Object.entries(to.tokens));

  const tokenAdded: TokenDiff[] = [];
  const tokenRemoved: TokenDiff[] = [];
  const tokenChanged: TokenDiff[] = [];

  for (const [token, value] of toTokens) {
    if (!fromTokens.has(token)) {
      tokenAdded.push({ token, from: null, to: value, type: 'added' });
    } else if (fromTokens.get(token) !== value) {
      tokenChanged.push({
        token,
        from: fromTokens.get(token) ?? null,
        to: value,
        type: 'changed',
      });
    }
  }

  for (const [token, value] of fromTokens) {
    if (!toTokens.has(token)) {
      tokenRemoved.push({ token, from: value, to: null, type: 'removed' });
    }
  }

  // Components
  const fromComponents = new Map(from.nodes.map((n) => [n.id, n]));
  const toComponents = new Map(to.nodes.map((n) => [n.id, n]));

  const componentAdded: ComponentDiff[] = [];
  const componentRemoved: ComponentDiff[] = [];
  const componentRenamed: ComponentDiff[] = [];

  for (const [id, node] of toComponents) {
    if (!fromComponents.has(id)) {
      componentAdded.push({
        id,
        name: node.name,
        file: node.file,
        type: 'added',
      });
    } else {
      const fromNode = fromComponents.get(id)!;
      if (fromNode.name !== node.name || fromNode.file !== node.file) {
        componentRenamed.push({
          id,
          name: node.name,
          file: node.file,
          type: 'renamed',
          from: { name: fromNode.name, file: fromNode.file },
          to: { name: node.name, file: node.file },
        });
      }
    }
  }

  for (const [id, node] of fromComponents) {
    if (!toComponents.has(id)) {
      componentRemoved.push({
        id,
        name: node.name,
        file: node.file,
        type: 'removed',
      });
    }
  }

  // Edges
  const fromEdges = new Set(from.edges.map(makeEdgeKey));
  const toEdges = new Set(to.edges.map(makeEdgeKey));

  const edgeAdded: EdgeDiff[] = [];
  const edgeRemoved: EdgeDiff[] = [];

  for (const edge of to.edges) {
    const key = makeEdgeKey(edge);
    if (!fromEdges.has(key)) {
      edgeAdded.push({
        from: edge.from,
        to: edge.to,
        relation: edge.relation,
        type: 'added',
      });
    }
  }

  for (const edge of from.edges) {
    const key = makeEdgeKey(edge);
    if (!toEdges.has(key)) {
      edgeRemoved.push({
        from: edge.from,
        to: edge.to,
        relation: edge.relation,
        type: 'removed',
      });
    }
  }

  // Rules - need style index for full diff, but we can diff by selector+file from manifest if available
  // For now, skip rule diff since rules are in StyleIndex not Manifest
  const ruleAdded: RuleDiff[] = [];
  const ruleRemoved: RuleDiff[] = [];
  const ruleChanged: RuleDiff[] = [];

  // Diagnostics - would need DiagnosticsFile, skip for now
  const diagAdded: DiagnosticDiff[] = [];
  const diagRemoved: DiagnosticDiff[] = [];
  const diagChanged: DiagnosticDiff[] = [];

  // Usage Map
  const fromUsage = new Map(Object.entries(from.usageMap ?? {}));
  const toUsage = new Map(Object.entries(to.usageMap ?? {}));

  const usageAdded: UsageMapDiff['added'] = {};
  const usageRemoved: UsageMapDiff['removed'] = {};
  const usageChanged: UsageMapDiff['changed'] = {};

  for (const [targetId, renderers] of toUsage) {
    if (!fromUsage.has(targetId)) {
      usageAdded[targetId] = renderers;
    } else {
      const fromRenderers = new Set(fromUsage.get(targetId)!);
      const toRenderers = new Set(renderers);
      const added = [...toRenderers].filter((r) => !fromRenderers.has(r));
      const removed = [...fromRenderers].filter((r) => !toRenderers.has(r));
      if (added.length > 0 || removed.length > 0) {
        usageChanged[targetId] = {
          from: [...fromRenderers].sort(),
          to: [...toRenderers].sort(),
        };
      }
    }
  }

  for (const [targetId, renderers] of fromUsage) {
    if (!toUsage.has(targetId)) {
      usageRemoved[targetId] = renderers;
    }
  }

  // Dead Components
  const fromDead = new Set(from.deadComponents.map((d) => d.id));
  const toDead = new Set(to.deadComponents.map((d) => d.id));

  const deadAdded = [...toDead].filter((id) => !fromDead.has(id));
  const deadRemoved = [...fromDead].filter((id) => !toDead.has(id));

  // Unused Exports
  const fromUnused = new Set(from.unusedExports.map((e) => `${e.file}:${e.exportName}`));
  const toUnused = new Set(to.unusedExports.map((e) => `${e.file}:${e.exportName}`));

  const unusedAdded = [...toUnused].filter((id) => !fromUnused.has(id));
  const unusedRemoved = [...fromUnused].filter((id) => !toUnused.has(id));

  return {
    from: JSON.stringify(from).slice(0, 50),
    to: JSON.stringify(to).slice(0, 50),
    tokens: { added: tokenAdded, removed: tokenRemoved, changed: tokenChanged },
    components: { added: componentAdded, removed: componentRemoved, renamed: componentRenamed },
    edges: { added: edgeAdded, removed: edgeRemoved },
    rules: { added: ruleAdded, removed: ruleRemoved, changed: ruleChanged },
    diagnostics: { added: diagAdded, removed: diagRemoved, changed: diagChanged },
    usageMap: { added: usageAdded, removed: usageRemoved, changed: usageChanged },
    deadComponents: { added: deadAdded, removed: deadRemoved },
    unusedExports: { added: unusedAdded, removed: unusedRemoved },
  };
}

export function diffDiagnostics(
  from: DiagnosticsFile,
  to: DiagnosticsFile,
): { added: DiagnosticDiff[]; removed: DiagnosticDiff[]; changed: DiagnosticDiff[] } {
  const fromDiags = new Map(from.diagnostics.map((d) => [makeDiagnosticKey(d), d]));
  const toDiags = new Map(to.diagnostics.map((d) => [makeDiagnosticKey(d), d]));

  const added: DiagnosticDiff[] = [];
  const removed: DiagnosticDiff[] = [];
  const changed: DiagnosticDiff[] = [];

  for (const [key, diag] of toDiags) {
    if (!fromDiags.has(key)) {
      added.push({ ...diag, type: 'added' });
    } else {
      const fromDiag = fromDiags.get(key)!;
      if (fromDiag.severity !== diag.severity || fromDiag.message !== diag.message) {
        changed.push({
          ...diag,
          type: 'changed',
          from: { severity: fromDiag.severity, message: fromDiag.message },
          to: { severity: diag.severity, message: diag.message },
        });
      }
    }
  }

  for (const [key, diag] of fromDiags) {
    if (!toDiags.has(key)) {
      removed.push({ ...diag, type: 'removed' });
    }
  }

  return { added, removed, changed };
}

export function formatDiffMarkdown(diff: DiffResult): string {
  const lines: string[] = [];
  lines.push('# Manifest Diff');
  lines.push('');
  lines.push(`From: \`${diff.from}...\``);
  lines.push(`To: \`${diff.to}...\``);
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
