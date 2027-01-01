import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findOpeningElements, parseForEdit } from '@snoopui/core/edits/index.js';
import snoopLoader from '../src/loader.js';

// The Next.js loader is what writes `data-snoop-src` under `next dev`. The
// edit planner locates elements from those values, so the columns must match
// what the planner expects.
function tagWithLoader(source: string, relativeFile: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const context = {
      resourcePath: join(process.cwd(), relativeFile),
      getOptions: () => ({}),
      callback: (err: Error | null, code?: string) => (err ? reject(err) : resolve(code ?? '')),
    };
    snoopLoader.call(context, source);
  });
}

describe('Next loader tagging and the edit planner', () => {
  it('writes data-snoop-src values the planner resolves to the same element', async () => {
    const source = [
      'export default function Page() {',
      '\treturn (',
      '\t\t<main className="page">',
      '\t\t\t<h1 className="title">Café ☕</h1><p className="body">x</p>',
      '\t\t</main>',
      '\t);',
      '}',
      '',
    ].join('\n');
    const tagged = await tagWithLoader(source, 'src/app/page.tsx');
    const values = [...tagged.matchAll(/data-snoop-src="([^"]+)"/g)].map((m) => m[1]!);
    expect(values).toHaveLength(3);
    expect(values[0]).toMatch(/^src\/app\/page\.tsx:3:3$/);

    const ast = parseForEdit(source, 'src/app/page.tsx');
    const names = values.map((value) => {
      const [, line, col] = /^.+:(\d+):(\d+)$/.exec(value)!;
      const found = findOpeningElements(ast, Number(line), Number(col));
      expect(found).toHaveLength(1);
      return source.slice(found[0]!.start!, found[0]!.start! + 3);
    });
    expect(names).toEqual(['<ma', '<h1', '<p ']);
  });

  it('resolves a line-1 element when the file starts with a BOM', async () => {
    const source = '\uFEFF<section className="card"><p className="body">x</p></section>;\n';
    const tagged = await tagWithLoader(source, 'src/app/bom.tsx');
    const values = [...tagged.matchAll(/data-snoop-src="([^"]+)"/g)].map((m) => m[1]!);
    expect(values).toHaveLength(2);
    const ast = parseForEdit(source, 'src/app/bom.tsx');
    const names = values.map((value) => {
      const [, line, col] = /^.+:(\d+):(\d+)$/.exec(value)!;
      const found = findOpeningElements(ast, Number(line), Number(col));
      expect(found).toHaveLength(1);
      return source.slice(found[0]!.start!, found[0]!.start! + 3);
    });
    expect(names).toEqual(['<se', '<p ']);
  });
});
