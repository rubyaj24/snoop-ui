import type { ComponentNode, Manifest } from '../schema/manifest.js';

export interface SourceLocation {
  file: string;
  line: number;
  col: number;
}

export interface ContainmentIndex {
  /** Innermost component that contains the source location. */
  resolve(src: string): string | undefined;
  /** Every component whose source range contains the location, innermost first. */
  componentsFor(src: string): string[];
  /** True when the source location sits inside the component's source range. */
  contains(componentId: string, src: string): boolean;
}

/**
 * Map a `file:line:col` source location to the component that contains it.
 *
 * The tagging transform records where an element is written; the scanner
 * records the source range of every component. The innermost component whose
 * range covers the element is the one that renders it, which is what
 * click-to-source needs.
 */
export function buildContainmentIndex(manifest: Manifest): ContainmentIndex {
  const byFile = new Map<string, ComponentNode[]>();

  for (const node of manifest.nodes) {
    if (!node.loc) {
      continue;
    }

    const list = byFile.get(node.file) ?? [];
    list.push(node);
    byFile.set(node.file, list);
  }

  const byId = new Map<string, ComponentNode>();
  for (const node of manifest.nodes) {
    byId.set(node.id, node);
  }

  function componentsFor(src: string): string[] {
    const location = parseSourceLocation(src);
    if (!location) {
      return [];
    }

    const candidates = byFile.get(location.file) ?? [];

    return candidates
      .filter((node) => node.loc && containsPosition(node.loc, location))
      .sort((a, b) => rangeSize(a) - rangeSize(b))
      .map((node) => node.id);
  }

  return {
    componentsFor,
    resolve(src) {
      return componentsFor(src)[0];
    },
    contains(componentId, src) {
      const node = byId.get(componentId);
      const location = parseSourceLocation(src);

      // A line range only means something inside the component's own file.
      if (!node?.loc || !location || node.file !== location.file) {
        return false;
      }

      return containsPosition(node.loc, location);
    },
  };
}

/** Parse the `file:line:col` format written by the tagging transform. */
export function parseSourceLocation(src: string): SourceLocation | undefined {
  const match = /^(.*):(\d+):(\d+)$/.exec(src);
  if (!match) {
    return undefined;
  }

  const [, file, line, col] = match;
  if (!file) {
    return undefined;
  }

  return { file, line: Number(line), col: Number(col) };
}

function containsPosition(
  range: { start: { line: number; col: number }; end: { line: number; col: number } },
  location: SourceLocation,
): boolean {
  return comparePositions(location, range.start) >= 0 && comparePositions(location, range.end) <= 0;
}

function comparePositions(
  a: { line: number; col: number },
  b: { line: number; col: number },
): number {
  if (a.line !== b.line) {
    return a.line < b.line ? -1 : 1;
  }

  if (a.col !== b.col) {
    return a.col < b.col ? -1 : 1;
  }

  return 0;
}

function rangeSize(node: ComponentNode): number {
  if (!node.loc) {
    return Number.MAX_SAFE_INTEGER;
  }

  const lines = node.loc.end.line - node.loc.start.line;
  const columns = node.loc.end.col - node.loc.start.col;

  return lines * 1_000_000 + columns;
}
