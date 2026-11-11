import type { ComponentNode, Manifest } from '../schema/manifest.js';

export interface ComponentTreeItem {
  node: ComponentNode;
  children: ComponentTreeItem[];
}

export interface ManifestIndex {
  nodes: ComponentNode[];
  roots: ComponentTreeItem[];
  byId: ReadonlyMap<string, ComponentNode>;
  renders: ReadonlyMap<string, ComponentNode[]>;
  renderedBy: ReadonlyMap<string, ComponentNode[]>;
}

const MAX_DEPTH = 100;

/**
 * Build the display tree from `renders` edges. A component renders under one
 * parent even if several components embed it, so the sidebar stays a tree. Any
 * node that cannot be reached from a root (a render cycle) is promoted to a
 * root instead of disappearing.
 */
export function indexManifest(manifest: Manifest): ManifestIndex {
  const nodes = manifest.nodes;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string, string[]>();
  const renderedBy = new Map<string, ComponentNode[]>();

  for (const edge of manifest.edges) {
    if (edge.relation !== 'renders' || edge.from === edge.to) {
      continue;
    }

    const from = byId.get(edge.from);
    const to = byId.get(edge.to);

    if (!from || !to) {
      continue;
    }

    const list = children.get(from.id) ?? [];
    list.push(to.id);
    children.set(from.id, list);

    const parents = renderedBy.get(to.id) ?? [];
    parents.push(from);
    renderedBy.set(to.id, parents);
  }

  const chosenParent = new Map<string, string>();
  for (const [parentId, childIds] of children) {
    for (const childId of childIds) {
      if (!chosenParent.has(childId)) {
        chosenParent.set(childId, parentId);
      }
    }
  }

  const visited = new Set<string>();

  function build(nodeId: string, depth: number): ComponentTreeItem | undefined {
    if (visited.has(nodeId) || depth > MAX_DEPTH) {
      return undefined;
    }

    const node = byId.get(nodeId);
    if (!node) {
      return undefined;
    }

    visited.add(nodeId);

    const childIds = (children.get(nodeId) ?? []).filter(
      (childId) => chosenParent.get(childId) === nodeId,
    );
    const items = childIds
      .map((childId) => build(childId, depth + 1))
      .filter((item): item is ComponentTreeItem => item !== undefined);

    items.sort((a, b) => compareNodes(a.node, b.node));

    return { node, children: items };
  }

  const roots = nodes
    .filter((node) => !chosenParent.has(node.id))
    .map((node) => build(node.id, 0))
    .filter((item): item is ComponentTreeItem => item !== undefined);

  // Cycles have no natural root. Show each remaining component once.
  for (const node of nodes) {
    if (!visited.has(node.id)) {
      const item = build(node.id, 0);
      if (item) {
        roots.push(item);
      }
    }
  }

  roots.sort((a, b) => compareNodes(a.node, b.node));

  for (const list of renderedBy.values()) {
    list.sort(compareNodes);
  }

  return { nodes, roots, byId, renders: childrenOf(children, byId), renderedBy };
}

export function filterNodes(nodes: ComponentNode[], query: string): ComponentNode[] {
  const needle = query.trim().toLowerCase();

  if (!needle) {
    return nodes;
  }

  return nodes.filter((node) =>
    `${node.name} ${node.file} ${node.exportName ?? ''}`.toLowerCase().includes(needle),
  );
}

function childrenOf(
  children: Map<string, string[]>,
  byId: Map<string, ComponentNode>,
): Map<string, ComponentNode[]> {
  const result = new Map<string, ComponentNode[]>();

  for (const [parentId, childIds] of children) {
    const list = childIds
      .map((childId) => byId.get(childId))
      .filter((node): node is ComponentNode => node !== undefined);
    list.sort(compareNodes);
    result.set(parentId, list);
  }

  return result;
}

function compareNodes(a: ComponentNode, b: ComponentNode): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
