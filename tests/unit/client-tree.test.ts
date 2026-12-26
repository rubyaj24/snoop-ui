import { describe, expect, it } from 'vitest';
import { filterNodes, indexManifest } from '../../src/client/tree.js';
import type { ComponentNode, Edge, Manifest } from '@snoopui/core/schema/manifest.js';

function node(name: string, file = `src/${name}.tsx`): ComponentNode {
  return { id: `cmp:${file}#${name}`, kind: 'component', name, file, props: [] };
}

function renders(from: ComponentNode, to: ComponentNode): Edge {
  return { from: from.id, to: to.id, relation: 'renders', confidence: 'EXTRACTED' };
}

function manifest(nodes: ComponentNode[], edges: Edge[]): Manifest {
  return {
    version: 1,
    tokens: {},
    nodes,
    edges,
    errors: [],
    usageMap: {},
    usageSites: [],
    deadComponents: [],
    unusedExports: [],
    jsxBlocks: [],
    cascade: [],
    impactGraph: {
      tokenToRules: {},
      ruleToComponents: {},
      componentToTokens: {},
      circularTokens: [],
      unusedTokens: [],
    },
  };
}

describe('indexManifest', () => {
  it('builds a tree from renders edges and sorts children by name', () => {
    const layout = node('Layout');
    const card = node('Card');
    const button = node('Button');
    const badge = node('Badge');

    const index = indexManifest(
      manifest(
        [layout, card, button, badge],
        [renders(layout, card), renders(layout, button), renders(card, badge)],
      ),
    );

    expect(index.roots.map((item) => item.node.name)).toEqual(['Layout']);
    expect(index.roots[0]?.children.map((item) => item.node.name)).toEqual(['Button', 'Card']);
    expect(index.roots[0]?.children[1]?.children.map((item) => item.node.name)).toEqual(['Badge']);
  });

  it('promotes unreachable components (cycles and orphans) to roots', () => {
    const a = node('A');
    const b = node('B');
    const alone = node('Alone');

    const index = indexManifest(manifest([a, b, alone], [renders(a, b), renders(b, a)]));

    expect(index.roots.map((item) => item.node.name)).toEqual(['A', 'Alone']);
    expect(index.roots[0]?.children.map((item) => item.node.name)).toEqual(['B']);
  });

  it('renders a shared component under a single parent', () => {
    const first = node('First');
    const second = node('Second');
    const shared = node('Shared');

    const index = indexManifest(
      manifest([first, second, shared], [renders(first, shared), renders(second, shared)]),
    );

    expect(index.roots[0]?.node.name).toBe('First');
    expect(index.roots[0]?.children.map((item) => item.node.name)).toEqual(['Shared']);
    expect(index.roots[1]?.children).toEqual([]);
    expect(index.renderedBy.get(shared.id)?.map((item) => item.name)).toEqual(['First', 'Second']);
  });

  it('ignores edges that point at unknown nodes and self-renders', () => {
    const app = node('App');

    const index = indexManifest(
      manifest(
        [app],
        [
          {
            from: app.id,
            to: 'cmp:src/Ghost.tsx#Ghost',
            relation: 'renders',
            confidence: 'EXTRACTED',
          },
          renders(app, app),
          { from: app.id, to: app.id, relation: 'imports', confidence: 'INFERRED' },
        ],
      ),
    );

    expect(index.roots.map((item) => item.node.name)).toEqual(['App']);
    expect(index.renders.size).toBe(0);
  });
});

describe('filterNodes', () => {
  const nodes = [node('Card'), node('Badge', 'src/components/Badge.tsx'), node('App')];

  it('returns every node for an empty query', () => {
    expect(filterNodes(nodes, '   ')).toHaveLength(3);
  });

  it('matches names and file paths case-insensitively', () => {
    expect(filterNodes(nodes, 'car').map((item) => item.name)).toEqual(['Card']);
    expect(filterNodes(nodes, 'components/badge').map((item) => item.name)).toEqual(['Badge']);
    expect(filterNodes(nodes, 'nope')).toEqual([]);
  });
});
