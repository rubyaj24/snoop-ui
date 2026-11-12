import { describe, expect, it } from 'vitest';
import { shouldTagFile, tagSource } from '../../src/runtime/tagging.js';

const source = `import { Card } from './Card';

export function App() {
  return (
    <main className="app">
      <Card title="Hi" />
      <section>
        <span>Text</span>
      </section>
    </main>
  );
}
`;

describe('tagSource', () => {
  it('adds a source attribute to every intrinsic element', () => {
    const result = tagSource(source, { file: 'src/App.tsx', extension: '.tsx' });

    expect(result.tags.map((tag) => tag.src)).toEqual([
      'src/App.tsx:5:5',
      'src/App.tsx:7:7',
      'src/App.tsx:8:9',
    ]);
    expect(result.code).toContain('<main data-snoop-src="src/App.tsx:5:5" className="app">');
    expect(result.code).toContain('<section data-snoop-src="src/App.tsx:7:7">');
    expect(result.code).toContain('<span data-snoop-src="src/App.tsx:8:9">Text</span>');
  });

  it('does not tag React components', () => {
    const result = tagSource(source, { file: 'src/App.tsx', extension: '.tsx' });

    expect(result.code).toContain('<Card title="Hi" />');
    expect(result.code).not.toContain('data-snoop-src="src/App.tsx:6:7"');
  });

  it('does not tag member expressions or fragments', () => {
    const result = tagSource(`export const A = () => (\n  <>\n    <Icons.Check />\n  </>\n);\n`, {
      file: 'src/A.tsx',
      extension: '.tsx',
    });

    expect(result.tags).toEqual([]);
    expect(result.code).not.toContain('data-snoop-src');
  });

  it('keeps the original source otherwise untouched', () => {
    const result = tagSource(source, { file: 'src/App.tsx', extension: '.tsx' });
    const stripped = result.code.replace(/ data-snoop-src="[^"]*"/g, '');

    expect(stripped).toBe(source);
  });

  it('does not tag an element twice', () => {
    const once = tagSource(source, { file: 'src/App.tsx', extension: '.tsx' });
    const twice = tagSource(once.code, { file: 'src/App.tsx', extension: '.tsx' });

    expect(twice.code).toBe(once.code);
    expect(twice.tags).toEqual([]);
  });

  it('tags custom elements', () => {
    const result = tagSource('export const A = () => <my-element />;\n', {
      file: 'src/A.tsx',
      extension: '.tsx',
    });

    expect(result.tags.map((tag) => tag.tag)).toEqual(['my-element']);
  });

  it('handles TypeScript syntax in TSX files', () => {
    const result = tagSource(
      `type Props = { title: string };\n\nexport function Title({ title }: Props) {\n  return <h1>{title}</h1>;\n}\n`,
      { file: 'src/Title.tsx', extension: '.tsx' },
    );

    expect(result.tags.map((tag) => tag.src)).toEqual(['src/Title.tsx:4:10']);
  });

  it('parses generic arrow functions in TypeScript files', () => {
    const result = tagSource(`export const identity = <T,>(value: T): T => value;\n`, {
      file: 'src/identity.ts',
      extension: '.ts',
    });

    expect(result.tags).toEqual([]);
    expect(result.code).toBe('export const identity = <T,>(value: T): T => value;\n');
  });

  it('leaves a file that does not parse untouched', () => {
    const broken = 'export function App( { return <div>;\n';
    const result = tagSource(broken, { file: 'src/App.tsx', extension: '.tsx' });

    expect(result.code).toBe(broken);
    expect(result.tags).toEqual([]);
  });

  it('escapes attribute characters in the source value', () => {
    const result = tagSource('export const A = () => <div />;\n', {
      file: 'src/a&b"c.tsx',
      extension: '.tsx',
    });

    expect(result.tags[0]?.src).toBe('src/a&b"c.tsx:1:24');
    expect(result.code).toContain(' data-snoop-src="src/a\u0026amp;b\u0026quot;c.tsx:1:24"');
  });

  it('reports the tag name and location for each element', () => {
    const result = tagSource(source, { file: 'src/App.tsx', extension: '.tsx' });
    const main = result.tags[0];

    expect(main).toEqual({
      src: 'src/App.tsx:5:5',
      file: 'src/App.tsx',
      line: 5,
      col: 5,
      tag: 'main',
    });
  });
});

describe('shouldTagFile', () => {
  it('accepts JSX-bearing files', () => {
    expect(shouldTagFile('/project/src/App.tsx')).toBe(true);
    expect(shouldTagFile('/project/src/App.jsx')).toBe(true);
  });

  it('rejects other files', () => {
    expect(shouldTagFile('/project/src/styles.css')).toBe(false);
    expect(shouldTagFile('/project/src/App.vue')).toBe(false);
  });
});
