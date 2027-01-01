import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extensionOf,
  findOpeningElements,
  findOpeningElementsAt,
  parseForEdit,
  parseSnoopSrc,
} from '../../src/edits/locate.js';
import { planEdits } from '../../src/edits/plan.js';
import { tagSource } from '../../src/runtime/tagging.js';

const repo = resolve(import.meta.dirname, '..', '..', '..', '..');

describe('parseSnoopSrc', () => {
  it('splits file, line and column', () => {
    expect(parseSnoopSrc('src/App.tsx:12:7')).toEqual({ file: 'src/App.tsx', line: 12, col: 7 });
    expect(parseSnoopSrc('a:b/c.tsx:1:2')).toEqual({ file: 'a:b/c.tsx', line: 1, col: 2 });
  });

  it.each([
    '',
    'src/App.tsx',
    'src/App.tsx:1',
    ':1:2',
    'src/App.tsx:0:1',
    'src/App.tsx:1:0',
    'a:x:2',
  ])('rejects %j', (value) => {
    expect(parseSnoopSrc(value)).toBeNull();
  });
});

describe('extensionOf', () => {
  it('lower-cases the extension and defaults to .tsx', () => {
    expect(extensionOf('src/A.JSX')).toBe('.jsx');
    expect(extensionOf('src/A.ts')).toBe('.ts');
    expect(extensionOf('Makefile')).toBe('.tsx');
  });
});

describe('parseForEdit', () => {
  it('throws on syntax errors that tagging would tolerate', () => {
    const broken = 'const a = <div>;\n';
    expect(() => parseForEdit(broken, 'a.tsx')).toThrow();
    expect(tagSource(broken, { file: 'a.tsx' }).code).toBeTypeOf('string');
  });

  it('parses TypeScript generics in .ts and JSX in .jsx', () => {
    expect(() => parseForEdit('const id = <T,>(v: T) => v;\n', 'a.ts')).not.toThrow();
    expect(() => parseForEdit('const a = <b className="x" />;\n', 'a.jsx')).not.toThrow();
  });
});

/**
 * The `data-snoop-src` contract. The tagging transform writes
 * `loc.start.line` and `loc.start.column + 1` of each opening element. The
 * planner finds the element from those two numbers alone, so a change to the
 * transform's column rule would make edits land on the wrong element. Every
 * tagged element must be found again, exactly once, at the `<` of its own tag.
 */
function assertContract(source: string, file: string): number {
  const { tags } = tagSource(source, { file, extension: extensionOf(file) });
  const ast = parseForEdit(source, file);

  for (const tag of tags) {
    const found = findOpeningElements(ast, tag.line, tag.col);
    expect(found, `${tag.src}`).toHaveLength(1);
    const node = found[0]!;
    expect(source.slice(node.start!, node.start! + 1 + tag.tag.length), tag.src).toBe(
      `<${tag.tag}`,
    );
    expect(findOpeningElementsAt(ast, node.start!)).toHaveLength(1);

    // A className edit through the planner may only splice inside this tag.
    const result = planEdits({
      source,
      file,
      edits: [
        {
          id: 'e',
          file,
          target: { src: tag.src },
          kind: 'className',
          name: 'className',
          from: null,
          to: 'contract-class',
        },
      ],
    });
    expect(result.outcomes[0]!.code, tag.src).not.toBe('target-ambiguous');
    for (const splice of result.splices) {
      expect(splice.start, tag.src).toBeGreaterThan(node.start!);
      expect(splice.end, tag.src).toBeLessThan(node.end!);
    }
  }
  return tags.length;
}

describe('data-snoop-src column contract', () => {
  const layouts: Array<[string, string]> = [
    ['plain', 'export const A = () => <div className="a"><span className="b" /></div>;\n'],
    [
      'tabs',
      'export const A = () => (\n\t<div className="a">\n\t\t<span className="b" />\n\t</div>\n);\n',
    ],
    [
      'CRLF',
      'export const A = () => (\r\n  <div className="a">\r\n    <span className="b" />\r\n  </div>\r\n);\r\n',
    ],
    [
      'lone CR',
      'export const A = () => (\r  <div className="a">\r    <span className="b" />\r  </div>\r);\r',
    ],
    [
      'BOM',
      '\uFEFFexport const A = () => (\n  <div className="a">\n    <span className="b" />\n  </div>\n);\n',
    ],
    [
      'non-ASCII before the tag on the line',
      'const t = "日本語 ☕é"; const A = () => <div className="a">é<b className="b">☕</b></div>;\n',
    ],
    [
      'astral characters before the tag',
      'const t = "😀😀"; const A = () => <div className="a"><b className="b" /></div>;\n',
    ],
    [
      'U+2028 line break',
      'const a = 1;\u2028const A = () => <div className="a"><b className="b" /></div>;\n',
    ],
    [
      'several elements on one line',
      'const A = () => <ul><li className="a" /><li className="b" /><li className="c" /></ul>;\n',
    ],
    [
      'fragment and member names',
      'const A = () => <><div className="a" /><Foo.Bar /><svg:rect /></>;\n',
    ],
    [
      'comments between attributes',
      'const A = () => (\n  <div /* c */ className="a" // x\n    id="i"\n  />\n);\n',
    ],
  ];

  it.each(layouts)('%s', (_name, source) => {
    expect(assertContract(source, 'src/A.tsx')).toBeGreaterThan(0);
  });

  it('holds for generic TypeScript components', () => {
    const source =
      'export function List<T>({ items }: { items: T[] }) {\n  return <ul className="l">{items.map((i) => <li key={String(i)} className="i" />)}</ul>;\n}\n';
    expect(assertContract(source, 'src/List.tsx')).toBe(2);
  });

  it('is a tested fact: the tag column is 1-based and points at the "<"', () => {
    const source = 'const A = () => <div />;\n';
    const { tags } = tagSource(source, { file: 'src/A.tsx' });
    expect(tags[0]).toMatchObject({ line: 1, col: 17 });
    expect(source.charAt(17 - 1)).toBe('<');
  });

  it('holds for every component in the demo apps', () => {
    const roots = ['examples/demo-vite/src', 'examples/demo-next/src'].map((dir) =>
      join(repo, dir),
    );
    const files = roots.flatMap(function walk(dir: string): string[] {
      return readdirSync(dir).flatMap((entry) => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return walk(path);
        return /\.(tsx|jsx)$/.test(entry) ? [path] : [];
      });
    });
    expect(files.length).toBeGreaterThan(10);

    let total = 0;
    for (const path of files) {
      total += assertContract(
        readFileSync(path, 'utf8'),
        relative(repo, path).split('\\').join('/'),
      );
    }
    expect(total).toBeGreaterThan(50);
  });
});
