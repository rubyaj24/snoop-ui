import type { Confidence } from '../schema/common.js';
import type { Diagnostic } from '../schema/diagnostics.js';
import type { ManifestJsxBlock } from '../schema/manifest.js';
import type { ExtractCandidateConfig } from '../schema/config.js';
import type { RuleContext, RuleResult } from './index.js';

const CODE = 'component/extract-candidate';
const MAX_PER_FILE = 5;
/** Project-wide cap, so a large repository does not produce hundreds of suggestions. */
const MAX_TOTAL = 50;
const SUB_BLOCK_SHARE = 0.4;

type Kind = 'large' | 'hardcoded' | 'repeated';

interface Finding {
  kind: Kind;
  block: ManifestJsxBlock;
  confidence: Confidence;
  message: string;
  ordinal?: number;
}

/**
 * Suggest extracting a component from large, repeated, or hardcoded JSX. The
 * scanner records the JSX structure; this rule only reads the manifest.
 * Fingerprints use the structural hash, never line numbers.
 */
export function runExtractCandidate(context: RuleContext): RuleResult {
  const options = context.config.extractCandidate;
  const blocks = context.manifest.jsxBlocks;
  const names = new Map(context.manifest.nodes.map((node) => [node.id, node.name]));
  const findings: Finding[] = [];
  const covered = new Map<string, ManifestJsxBlock[]>();

  const isCovered = (block: ManifestJsxBlock) =>
    (covered.get(block.file) ?? []).some((outer) => contains(outer, block));
  const cover = (block: ManifestJsxBlock) => {
    covered.set(block.file, [...(covered.get(block.file) ?? []), block]);
  };

  // Large blocks. Whole-component roots only count as a last resort.
  const large = blocks.filter((block) => isLarge(block, options));
  const nestedFirst = (a: ManifestJsxBlock, b: ManifestJsxBlock) =>
    Number(a.root && wholeScope(a)) - Number(b.root && wholeScope(b)) || b.nodes - a.nodes;
  const flaggedScopes = new Set<string>();

  for (const block of [...large].sort(nestedFirst)) {
    if (isCovered(block) || !isLargeCandidate(block, options)) continue;
    const scope = scopeKey(block);
    if (wholeScope(block) && flaggedScopes.has(scope)) continue;
    flaggedScopes.add(scope);
    cover(block);
    findings.push({
      kind: 'large',
      block,
      confidence: 'EXTRACTED',
      message: `This JSX block has ${block.nodes} elements nested ${block.depth} levels deep. Consider extracting it into a component${suggest(block, names)}.`,
    });
  }

  // Hardcoded copy in pages.
  const hardcoded = blocks
    .filter(
      (block) =>
        block.isPage &&
        block.textNodes >= options.minTextNodes &&
        block.componentUsages === 0 &&
        !block.mapRoot &&
        !block.inLoop,
    )
    .sort(nestedFirst);
  for (const block of hardcoded) {
    if (isCovered(block)) continue;
    if (wholeScope(block) && flaggedScopes.has(scopeKey(block))) continue;
    flaggedScopes.add(scopeKey(block));
    cover(block);
    findings.push({
      kind: 'hardcoded',
      block,
      confidence: 'INFERRED',
      message: `This page has ${block.textNodes} hardcoded text nodes in plain markup with no components. Consider moving it into a component that takes props${suggest(block, names)}.`,
    });
  }

  // Repeated markup across or within files.
  const groups = new Map<string, ManifestJsxBlock[]>();
  for (const block of blocks) {
    if (block.nodes < options.minRepeatNodes || block.mapRoot || block.inLoop) continue;
    groups.set(block.hash, [...(groups.get(block.hash) ?? []), block]);
  }

  const repeated = [...groups.entries()]
    .filter(([, group]) => group.length >= options.minRepeatCount)
    .sort(([, a], [, b]) => (b[0]?.nodes ?? 0) - (a[0]?.nodes ?? 0) || compare(a[0], b[0]));

  for (const [, group] of repeated) {
    const sorted = [...group].sort(compareBlocks);
    const fresh = sorted.filter((block) => !isCovered(block));
    if (fresh.length < options.minRepeatCount) continue;
    const [first, ...others] = fresh;
    if (!first) continue;
    sorted.forEach(cover);

    for (const block of others) {
      findings.push({
        kind: 'repeated',
        block,
        confidence: 'INFERRED',
        message: `This markup (${block.nodes} elements) matches the block at ${first.file}:${first.range.start.line}, which appears ${fresh.length} times. Consider extracting a shared component${suggest(block, names)}.`,
      });
    }
  }

  return { diagnostics: toDiagnostics(findings) };
}

function isLarge(block: ManifestJsxBlock, options: ExtractCandidateConfig): boolean {
  return block.nodes >= options.minNodes && block.depth >= options.minDepth;
}

function isLargeCandidate(block: ManifestJsxBlock, options: ExtractCandidateConfig): boolean {
  const share = block.nodes / block.componentNodes;

  if (block.isPage) {
    return !wholeScope(block) || block.nodes >= options.minNodes * 2;
  }

  if (wholeScope(block)) {
    return block.componentNodes > options.minNodes * 2;
  }

  return (share >= SUB_BLOCK_SHARE && share < 1) || block.componentNodes > options.minNodes * 2;
}

/** The block is (almost) everything its component or file renders. */
function wholeScope(block: ManifestJsxBlock): boolean {
  return block.root && block.nodes / block.componentNodes >= 0.99;
}

function scopeKey(block: ManifestJsxBlock): string {
  return `${block.file}\u0000${block.component ?? ''}`;
}

function contains(outer: ManifestJsxBlock, inner: ManifestJsxBlock): boolean {
  if (outer === inner) return true;
  return (
    position(outer.range.start) <= position(inner.range.start) &&
    position(inner.range.end) <= position(outer.range.end)
  );
}

function position(point: { line: number; col: number }): number {
  return point.line * 100_000 + point.col;
}

function compare(a: ManifestJsxBlock | undefined, b: ManifestJsxBlock | undefined): number {
  return a && b ? compareBlocks(a, b) : 0;
}

function compareBlocks(a: ManifestJsxBlock, b: ManifestJsxBlock): number {
  return (
    (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) ||
    a.range.start.line - b.range.start.line ||
    a.range.start.col - b.range.start.col
  );
}

function suggest(block: ManifestJsxBlock, names: Map<string, string>): string {
  const heading = pascal(block.heading ?? '');
  const owner = block.component ? names.get(block.component) : undefined;
  const name = heading ? `${heading}Section` : owner ? `${owner}Section` : '';
  return name ? ` (for example <${name} />)` : '';
}

function pascal(text: string): string {
  return text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
    .replace(/^[0-9]+/, '');
}

function toDiagnostics(findings: Finding[]): Diagnostic[] {
  const ordinals = new Map<string, number>();
  const byFile = new Map<string, Finding[]>();

  // The ordinal tells identical blocks apart. It counts within the owning
  // component, so adding a copy in another component of the file does not
  // shift existing fingerprints.
  for (const finding of [...findings].sort((a, b) => compareBlocks(a.block, b.block))) {
    const key = `${finding.kind}\u0000${finding.block.file}\u0000${finding.block.component ?? ''}\u0000${finding.block.hash}`;
    ordinals.set(key, (ordinals.get(key) ?? 0) + 1);
    finding.ordinal = ordinals.get(key) ?? 1;
    byFile.set(finding.block.file, [...(byFile.get(finding.block.file) ?? []), finding]);
  }

  const bySize = (a: Finding, b: Finding) =>
    b.block.nodes - a.block.nodes || compareBlocks(a.block, b.block);
  const kept = [...byFile.values()]
    .flatMap((group) => [...group].sort(bySize).slice(0, MAX_PER_FILE))
    .sort(bySize)
    .slice(0, MAX_TOTAL);

  const diagnostics: Diagnostic[] = [];
  for (const finding of kept) {
    const { block } = finding;
    const ordinal = finding.ordinal ?? 1;
    const owner = block.component ? `${block.component}:` : '';
    diagnostics.push({
      code: CODE,
      severity: 'info',
      confidence: finding.confidence,
      file: block.file,
      range: block.range,
      message: finding.message,
      fingerprint: `${CODE}:${finding.kind}:${block.file}:${owner}${block.hash}:${ordinal}`,
    });
  }

  return diagnostics;
}
