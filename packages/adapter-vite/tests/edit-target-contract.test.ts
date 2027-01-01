import { describe, expect, it } from 'vitest';
import type { Plugin } from 'vite';
import { findOpeningElements, parseForEdit } from '@snoopui/core/edits/index.js';
import { snoop } from '../src/vite.js';

// The Vite tagging transform is what writes `data-snoop-src` in a dev server.
// The edit planner locates elements from those values, so the columns must
// match what the planner expects.
const ROOT = '/work/app';

function tagWithVitePlugin(code: string, relativeFile: string): string {
  const plugin = snoop({ runtime: false }).find((p) => p.name === 'snoop-ui') as Plugin & {
    configResolved: (config: { root: string }) => void;
    transform: { handler: (code: string, id: string) => { code: string } | undefined };
  };
  plugin.configResolved({ root: ROOT });
  return plugin.transform.handler(code, `${ROOT}/${relativeFile}`)?.code ?? code;
}

describe('Vite tagging and the edit planner', () => {
  it('writes data-snoop-src values the planner resolves to the same element', () => {
    const source = [
      'export const Card = () => (',
      '\t<section className="card">',
      '\t\t<h2 className="title">Café ☕</h2><p className="body">x</p>',
      '\t</section>',
      ');',
      '',
    ].join('\r\n');
    const tagged = tagWithVitePlugin(source, 'src/Card.tsx');
    const values = [...tagged.matchAll(/data-snoop-src="([^"]+)"/g)].map((m) => m[1]!);
    expect(values).toHaveLength(3);

    const ast = parseForEdit(source, 'src/Card.tsx');
    const names = values.map((value) => {
      const [, line, col] = /^.+:(\d+):(\d+)$/.exec(value)!;
      const found = findOpeningElements(ast, Number(line), Number(col));
      expect(found).toHaveLength(1);
      return source.slice(found[0]!.start!, found[0]!.start! + 3);
    });
    expect(names).toEqual(['<se', '<h2', '<p ']);
  });

  it('resolves a line-1 element when the file starts with a BOM', () => {
    const source = '\uFEFF<section className="card"><p className="body">x</p></section>;\n';
    const tagged = tagWithVitePlugin(source, 'src/Bom.tsx');
    const values = [...tagged.matchAll(/data-snoop-src="([^"]+)"/g)].map((m) => m[1]!);
    expect(values).toHaveLength(2);
    const ast = parseForEdit(source, 'src/Bom.tsx');
    const names = values.map((value) => {
      const [, line, col] = /^.+:(\d+):(\d+)$/.exec(value)!;
      const found = findOpeningElements(ast, Number(line), Number(col));
      expect(found).toHaveLength(1);
      return source.slice(found[0]!.start!, found[0]!.start! + 3);
    });
    expect(names).toEqual(['<se', '<p ']);
  });
});
