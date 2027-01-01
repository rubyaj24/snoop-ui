import { describe, expect, it } from 'vitest';
import { applyUnifiedDiff } from '../../src/edits/diff.js';
import { planEdits } from '../../src/edits/plan.js';
import type { PlanResult } from '../../src/edits/plan.js';
import { sha256Hex } from '../../src/edits/hash.js';
import { tagSource } from '../../src/runtime/tagging.js';
import type { EditRequest } from '../../src/schema/edits.js';

const FILE = 'src/Button.tsx';

/** `file:line:col` of the first occurrence of `needle` (its `<`), 1-based. */
function srcOf(source: string, needle: string, nth = 0): string {
  let offset = -1;
  for (let count = 0; count <= nth; count += 1) {
    offset = source.indexOf(needle, offset + 1);
  }
  expect(offset, `"${needle}" not found`).toBeGreaterThanOrEqual(0);
  const before = source.slice(0, offset);
  const line = before.split(/\r\n|\r|\n|\u2028|\u2029/).length;
  const col = offset - Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r'));
  return `${FILE}:${line}:${col}`;
}

function edit(source: string, needle: string, patch: Partial<EditRequest>, nth = 0): EditRequest {
  return {
    id: 'e1',
    file: FILE,
    target: { src: srcOf(source, needle, nth) },
    kind: 'className',
    name: 'className',
    from: null,
    to: 'next',
    ...patch,
  };
}

function plan(source: string, ...edits: EditRequest[]): PlanResult {
  return planEdits({ source, file: FILE, edits });
}

/** Byte range (in the old string) that differs between old and new text. */
function changedRange(
  before: string,
  after: string,
): { start: number; oldEnd: number; newEnd: number } {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start])
    start += 1;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  return { start, oldEnd, newEnd };
}

describe('planEdits: writable className literals', () => {
  const cases: Array<[string, string, string]> = [
    ['double-quoted JSX string', '<div className="a b">x</div>', '<div className="next">x</div>'],
    ['single-quoted JSX string', "<div className='a b'>x</div>", "<div className='next'>x</div>"],
    [
      'string in an expression container',
      '<div className={"a b"}>x</div>',
      '<div className={"next"}>x</div>',
    ],
    [
      'single-quoted in a container',
      "<div className={'a b'}>x</div>",
      "<div className={'next'}>x</div>",
    ],
    [
      'template without expressions',
      '<div className={`a b`}>x</div>',
      '<div className={`next`}>x</div>',
    ],
    ['empty string', '<div className="">x</div>', '<div className="next">x</div>'],
  ];

  it.each(cases)('%s', (_name, element, expected) => {
    const source = `export const A = () => (\n  ${element}\n);\n`;
    const result = plan(source, edit(source, '<div', {}));

    expect(result.outcomes[0]).toMatchObject({ status: 'writable' });
    expect(result.newSource).toBe(source.replace(element, expected));
    expect(result.splices).toHaveLength(1);
  });

  it('reports the current value and line', () => {
    const source = 'const A = () => (\n  <div\n    className="a b"\n  />\n);\n';
    const result = plan(source, edit(source, '<div', { from: 'a b' }));

    expect(result.outcomes[0]).toMatchObject({ status: 'writable', current: 'a b', line: 3 });
  });

  it('switches the delimiter when the new value has the current quote', () => {
    const source = '<div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { to: `it's "ok"` }));
    // Both quote kinds: keep the delimiter and use an entity.
    expect(result.newSource).toBe('<div className="it\'s &quot;ok&quot;">x</div>;\n');

    const single = plan(source, edit(source, '<div', { to: 'say "hi"' }));
    expect(single.newSource).toBe(`<div className='say "hi"'>x</div>;\n`);
  });

  it('escapes JS strings and templates in expression containers', () => {
    const s = `<div className={'a'}>x</div>;\n`;
    expect(plan(s, edit(s, '<div', { to: "it's\\ \n" })).newSource).toBe(
      `<div className={'it\\'s\\\\ \\n'}>x</div>;\n`,
    );
    const t = '<div className={`a`}>x</div>;\n';
    expect(plan(t, edit(t, '<div', { to: 'a`b${c}' })).newSource).toBe(
      '<div className={`a\\`b\\${c}`}>x</div>;\n',
    );
  });

  it('round-trips a value with HTML entity text through the parser', () => {
    const source = '<div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { to: 'a &amp; b' }));
    expect(result.outcomes[0]!.status).toBe('writable');
    expect(result.newSource).toBe('<div className="a &amp;amp; b">x</div>;\n');
  });

  it('decodes entities when checking `from`', () => {
    const source = '<div className="a &amp; b">x</div>;\n';
    const ok = plan(source, edit(source, '<div', { from: 'a & b', to: 'c' }));
    expect(ok.outcomes[0]!.status).toBe('writable');
  });

  it('treats an unchanged value as writable with no splice', () => {
    const source = '<div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { to: 'a' }));
    expect(result.outcomes[0]).toMatchObject({ status: 'writable', unchanged: true });
    expect(result.newSource).toBeUndefined();
    expect(result.splices).toEqual([]);
  });
});

describe('planEdits: read-only className values', () => {
  const cases: Array<[string, string, string]> = [
    ['cn() call', '<div className={cn("a", b)}>x</div>', 'call-expression'],
    ['clsx() call', '<div className={clsx({ a: b })}>x</div>', 'call-expression'],
    ['member call', '<div className={styles.card()}>x</div>', 'call-expression'],
    ['ternary', '<div className={on ? "a" : "b"}>x</div>', 'conditional'],
    ['logical', '<div className={on && "a"}>x</div>', 'logical'],
    ['concatenation', '<div className={"a " + b}>x</div>', 'concatenation'],
    ['template with ${}', '<div className={`a ${b}`}>x</div>', 'template-expression'],
    ['variable', '<div className={klass}>x</div>', 'variable'],
    ['member expression', '<div className={styles.card}>x</div>', 'member-expression'],
    ['CSS-in-JS tagged template', '<div className={css`color: red;`}>x</div>', 'tagged-template'],
    ['boolean attribute', '<div className>x</div>', 'boolean-attribute'],
    ['object expression', '<div className={{ a: 1 }}>x</div>', 'other'],
  ];

  it.each(cases)('%s', (_name, element, detail) => {
    const source = `const A = () => ${element};\n`;
    const result = plan(source, edit(source, '<div', {}));

    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'not-literal', detail });
    expect(result.outcomes[0]!.message).toMatch(/so Snoop will not change it/);
    expect(result.splices).toEqual([]);
    expect(result.newSource).toBeUndefined();
    expect(result.diff).toBeUndefined();
  });

  it('names the call in the explanation', () => {
    const source = 'const A = () => <div className={cn("a", b)}>x</div>;\n';
    const result = plan(source, edit(source, '<div', {}));
    expect(result.outcomes[0]!.message).toContain('`cn(...)`');
  });

  it('does not add a missing className', () => {
    const source = 'const A = () => <div id="x">x</div>;\n';
    const result = plan(source, edit(source, '<div', {}));
    expect(result.outcomes[0]).toMatchObject({
      status: 'readonly',
      code: 'no-literal-attribute',
      message: 'No literal attribute to edit.',
    });
    expect(result.newSource).toBeUndefined();
  });

  it('does not treat a css prop as a className', () => {
    const source = 'const A = () => <div css={css`color: red;`}>x</div>;\n';
    expect(plan(source, edit(source, '<div', {})).outcomes[0]!.code).toBe('no-literal-attribute');
  });

  it('refuses prop edits (preview only in 0.7)', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { kind: 'prop', name: 'title' }));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'unsupported-kind' });
  });

  it('refuses a non-string class value', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { to: 3 }));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'invalid-value' });
  });
});

describe('planEdits: spread and duplicate attributes', () => {
  it('warns when a later spread can override the attribute', () => {
    const source = 'const A = (p) => (\n  <div className="a" {...p}>x</div>\n);\n';
    const result = plan(source, edit(source, '<div', {}));
    expect(result.outcomes[0]!.status).toBe('writable');
    expect(result.outcomes[0]!.warnings).toEqual([
      { code: 'spread-override', line: 2, message: 'A spread on line 2 can override this value.' },
    ]);
  });

  it('does not warn about a spread before the attribute', () => {
    const source = 'const A = (p) => <div {...p} className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', {}));
    expect(result.outcomes[0]).toMatchObject({ status: 'writable', warnings: [] });
  });

  it('targets the last duplicate and reports the first', () => {
    const source = 'const A = () => <div className="first" className="second">x</div>;\n';
    const result = plan(source, edit(source, '<div', { from: 'second', to: 'third' }));
    expect(result.newSource).toBe(
      'const A = () => <div className="first" className="third">x</div>;\n',
    );
    expect(result.outcomes[0]!.warnings[0]).toMatchObject({ code: 'duplicate-attribute', line: 1 });
  });
});

describe('planEdits: BOM through the tagging transform', () => {
  it('resolves a line-1 element tagged from BOM text', () => {
    const source = '\uFEFF<div className="a">x</div>;\n';
    const tagged = tagSource(source, { file: FILE }).code;
    const value = /data-snoop-src="([^"]+)"/.exec(tagged)?.[1];
    expect(value).toBeDefined();
    const result = plan(source, {
      id: 'e1',
      file: FILE,
      target: { src: value! },
      kind: 'className',
      name: 'className',
      from: 'a',
      to: 'b',
    });
    expect(result.outcomes[0]).toMatchObject({ status: 'writable' });
    expect(result.newSource).toBe('\uFEFF<div className="b">x</div>;\n');
  });
});

describe('planEdits: style objects', () => {
  const style = (body: string) => `const A = () => <div style={${body}}>x</div>;\n`;

  it('replaces a string value keeping its quote style', () => {
    const source = style(`{ color: "red", margin: 4 }`);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'blue' }));
    expect(result.newSource).toBe(style(`{ color: "blue", margin: 4 }`));
  });

  it('replaces a number with a number and a string with a number', () => {
    const source = style(`{ color: 'red', margin: 4 }`);
    const a = plan(source, edit(source, '<div', { kind: 'style', name: 'margin', to: 12 }));
    expect(a.newSource).toBe(style(`{ color: 'red', margin: 12 }`));
    const b = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 0 }));
    expect(b.newSource).toBe(style(`{ color: 0, margin: 4 }`));
  });

  it('replaces a negative number and a quoted key', () => {
    const source = style(`{ 'margin-top': -4, "--x": '1px' }`);
    const a = plan(
      source,
      edit(source, '<div', { kind: 'style', name: 'margin-top', from: -4, to: -8 }),
    );
    expect(a.newSource).toBe(style(`{ 'margin-top': -8, "--x": '1px' }`));
    const b = plan(source, edit(source, '<div', { kind: 'style', name: '--x', to: '2px' }));
    expect(b.newSource).toBe(style(`{ 'margin-top': -4, "--x": '2px' }`));
  });

  it('treats a quoted kebab-case key as the camelCase property and keeps its spelling', () => {
    const source = style(`{ 'background-color': 'red', margin: 4 }`);
    const result = plan(
      source,
      edit(source, '<div', { kind: 'style', name: 'backgroundColor', from: 'red', to: 'blue' }),
    );
    expect(result.newSource).toBe(style(`{ 'background-color': 'blue', margin: 4 }`));
    expect(result.newSource).not.toContain('backgroundColor');
  });

  it('replaces one property and inserts another on the same object', () => {
    const source = style(`{ color: 'red', margin: 4 }`);
    const result = plan(
      source,
      edit(source, '<div', { id: 'a', kind: 'style', name: 'margin', from: 4, to: 8 }),
      edit(source, '<div', { id: 'b', kind: 'style', name: 'padding', to: 2 }),
    );
    expect(result.newSource).toBe(style(`{ color: 'red', margin: 8, padding: 2 }`));
    expect(result.outcomes.map((o) => o.status)).toEqual(['writable', 'writable']);
  });

  it('replaces the last property and inserts a new one, in either request order', () => {
    const source = style(`{ color: 'red', margin: 4 }`);
    const expected = style(`{ color: 'red', margin: 8, padding: 2 }`);
    const replace = edit(source, '<div', {
      id: 'a',
      kind: 'style',
      name: 'margin',
      from: 4,
      to: 8,
    });
    const insert = edit(source, '<div', { id: 'b', kind: 'style', name: 'padding', to: 2 });
    expect(plan(source, replace, insert).newSource).toBe(expected);
    expect(plan(source, insert, replace).newSource).toBe(expected);
    const trailing = style(`{ color: 'red', margin: 4, }`);
    const withComma = plan(
      trailing,
      edit(trailing, '<div', { id: 'a', kind: 'style', name: 'margin', from: 4, to: 8 }),
      edit(trailing, '<div', { id: 'b', kind: 'style', name: 'padding', to: 2 }),
    );
    expect(withComma.outcomes.map((o) => o.status)).toEqual(['writable', 'writable']);
    expect(withComma.newSource).toBe(style(`{ color: 'red', margin: 8, padding: 2, }`));
  });

  it('replaces the last of duplicate keys, which is the winner', () => {
    const source = style(`{ color: 'a', color: 'b' }`);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'c' }));
    expect(result.newSource).toBe(style(`{ color: 'a', color: 'c' }`));
  });

  it('adds a property to a single-line object', () => {
    const source = style(`{ color: 'red' }`);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'margin', to: 4 }));
    expect(result.newSource).toBe(style(`{ color: 'red', margin: 4 }`));
    expect(result.outcomes[0]).toMatchObject({ status: 'writable' });
  });

  it('adds to an empty object', () => {
    const source = style(`{}`);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'margin', to: 4 }));
    expect(result.newSource).toBe(style(`{ margin: 4 }`));
    const spaced = style(`{ }`);
    const again = plan(spaced, edit(spaced, '<div', { kind: 'style', name: 'margin', to: 4 }));
    expect(again.newSource).toBe(style(`{ margin: 4 }`));
  });

  it('adds to a multi-line object with its indentation, trailing comma and CRLF', () => {
    const source =
      "const A = () => (\n  <div\n    style={{\n\tcolor: 'red',\n\tmargin: 4,\n    }}\n  />\n);\n";
    const lf = plan(source, edit(source, '<div', { kind: 'style', name: 'padding', to: '2px' }));
    expect(lf.newSource).toBe(
      "const A = () => (\n  <div\n    style={{\n\tcolor: 'red',\n\tmargin: 4,\n\tpadding: '2px',\n    }}\n  />\n);\n",
    );

    const crlf = source.replace(/\n/g, '\r\n');
    const result = plan(crlf, edit(crlf, '<div', { kind: 'style', name: 'padding', to: '2px' }));
    expect(result.newSource).toBe(lf.newSource!.replace(/\n/g, '\r\n'));
  });

  it('quotes a key that is not an identifier', () => {
    const source = style(`{ color: "red" }`);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: '--gap', to: '4px' }));
    expect(result.newSource).toBe(style(`{ color: "red", "--gap": "4px" }`));
  });

  it('merges several added properties into one splice', () => {
    const source = style(`{ color: 'red' }`);
    const result = plan(
      source,
      edit(source, '<div', { id: 'a', kind: 'style', name: 'margin', to: 4 }),
      edit(source, '<div', { id: 'b', kind: 'style', name: 'padding', to: 2 }),
    );
    expect(result.splices).toHaveLength(1);
    expect(result.newSource).toBe(style(`{ color: 'red', margin: 4, padding: 2 }`));
    expect(result.outcomes.map((o) => o.status)).toEqual(['writable', 'writable']);
  });

  const readOnly: Array<[string, string, string]> = [
    ['variable style', 'styles', 'variable'],
    ['call', 'getStyle()', 'call-expression'],
    ['spread element', '{ ...base, color: "red" }', 'spread-element'],
    ['computed key', '{ [key]: 1, color: "red" }', 'computed-key'],
    ['method', '{ color() { return 1; } }', 'method'],
    ['expression value', '{ color: theme.fg }', 'member-expression'],
    ['identifier value', '{ color: fg }', 'variable'],
    ['shorthand value', '{ color }', 'variable'],
    ['template with ${}', '{ color: `${a}px` }', 'template-expression'],
    ['conditional value', '{ color: on ? "a" : "b" }', 'conditional'],
  ];
  it.each(readOnly)('%s is read-only', (_name, body, detail) => {
    const source = style(body);
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'blue' }));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'not-literal', detail });
    expect(result.newSource).toBeUndefined();
  });

  it('is read-only when style is a string attribute', () => {
    const source = 'const A = () => <div style="color: red">x</div>;\n';
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'blue' }));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'not-literal' });
  });

  it('does not add a missing style attribute', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'blue' }));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'no-literal-attribute' });
  });

  it('refuses boolean and non-finite style values', () => {
    const source = style(`{ color: 'red' }`);
    for (const to of [true, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to }));
      expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'invalid-value' });
    }
  });

  it('warns about a later spread for style too', () => {
    const source = 'const A = (p) => <div style={{ color: "a" }} {...p}>x</div>;\n';
    const result = plan(source, edit(source, '<div', { kind: 'style', name: 'color', to: 'b' }));
    expect(result.outcomes[0]!.warnings[0]).toMatchObject({ code: 'spread-override' });
  });
});

describe('planEdits: value-changed check', () => {
  it('refuses when the source no longer holds `from`', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', { from: 'old', to: 'new' }));
    expect(result.outcomes[0]).toMatchObject({
      status: 'readonly',
      code: 'value-changed',
      current: 'a',
    });
    expect(result.outcomes[0]!.message).toContain('`old`');
    expect(result.newSource).toBeUndefined();
  });

  it('checks style values and absent properties', () => {
    const source = 'const A = () => <div style={{ margin: 4 }}>x</div>;\n';
    const changed = plan(
      source,
      edit(source, '<div', { kind: 'style', name: 'margin', from: 8, to: 2 }),
    );
    expect(changed.outcomes[0]).toMatchObject({ code: 'value-changed', current: 4 });
    const absent = plan(
      source,
      edit(source, '<div', { kind: 'style', name: 'color', from: 'red', to: 'b' }),
    );
    expect(absent.outcomes[0]).toMatchObject({ code: 'value-changed' });
    const fine = plan(
      source,
      edit(source, '<div', { kind: 'style', name: 'margin', from: 4, to: 2 }),
    );
    expect(fine.outcomes[0]!.status).toBe('writable');
  });
});

describe('planEdits: locating the element', () => {
  const source = 'const A = () => <div className="a"><div className="b" /></div>;\n';

  it('targets only the element at the line and column', () => {
    const inner = plan(source, edit(source, '<div', { to: 'X' }, 1));
    expect(inner.newSource).toBe(
      'const A = () => <div className="a"><div className="X" /></div>;\n',
    );
    const outer = plan(source, edit(source, '<div', { to: 'X' }, 0));
    expect(outer.newSource).toBe(
      'const A = () => <div className="X"><div className="b" /></div>;\n',
    );
  });

  it.each([
    ['no element at that position', `${FILE}:9:9`],
    ['a column inside the element', `${FILE}:1:18`],
    ['a malformed value', 'nonsense'],
    ['line zero', `${FILE}:0:1`],
    ['a different file', `src/Other.tsx:1:17`],
  ])('is ambiguous for %s', (_name, src) => {
    const result = plan(source, { ...edit(source, '<div', {}), target: { src } });
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'target-ambiguous' });
    expect(result.newSource).toBeUndefined();
  });

  it('is ambiguous when the request file differs from the planned file', () => {
    const result = plan(source, { ...edit(source, '<div', {}), file: 'src/Other.tsx' });
    expect(result.outcomes[0]!.code).toBe('target-ambiguous');
  });

  it('accepts a file path that contains colons', () => {
    const colon = 'src/a:b.tsx';
    const result = planEdits({
      source,
      file: colon,
      edits: [{ ...edit(source, '<div', {}), file: colon, target: { src: `${colon}:1:17` } }],
    });
    expect(result.outcomes[0]!.status).toBe('writable');
  });
});

describe('planEdits: not string replace', () => {
  it('changes only the targeted element when the same text repeats', () => {
    const source = [
      '// className="dup" appears in this comment',
      'const note = \'className="dup"\';',
      'export const A = () => (',
      '  <ul>',
      '    <li className="dup">one</li>',
      '    <li className="dup">two</li>',
      '  </ul>',
      ');',
      '',
    ].join('\n');
    const result = plan(source, edit(source, '<li', { from: 'dup', to: 'changed' }, 1));

    expect(result.newSource).toBe(
      source.replace('<li className="dup">two', '<li className="changed">two'),
    );
    expect(result.newSource!.match(/className="dup"/g)).toHaveLength(3);
  });
});

describe('planEdits: byte fidelity', () => {
  const body = (eol: string) =>
    [
      "import { x } from './x';",
      '',
      '// comment with "quotes" and tabs',
      'export const A = () => (',
      '\t<section\tclassName=\'one two\'   id="s">',
      '\t\t<p>café ☕ 日本語</p>',
      '\t</section>',
      ');',
    ].join(eol);

  const variants: Array<[string, string]> = [
    ['LF', `${body('\n')}\n`],
    ['CRLF', `${body('\r\n')}\r\n`],
    ['BOM and LF', `\uFEFF${body('\n')}\n`],
    ['BOM and CRLF', `\uFEFF${body('\r\n')}\r\n`],
    ['no trailing newline', body('\n')],
    ['no trailing newline, CRLF', body('\r\n')],
    ['several trailing newlines', `${body('\n')}\n\n\n`],
    ['lone CR line endings', body('\r')],
  ];

  it.each(variants)('%s: only the literal bytes change', (_name, source) => {
    const sectionIndex = source.indexOf('<section');
    const before = source.slice(0, sectionIndex);
    const line = before.split(/\r\n|\r|\n/).length;
    const lineStart = Math.max(before.lastIndexOf('\n'), before.lastIndexOf('\r')) + 1;
    const request: EditRequest = {
      id: 'e1',
      file: FILE,
      target: { src: `${FILE}:${line}:${sectionIndex - lineStart + 1}` },
      kind: 'className',
      name: 'className',
      from: 'one two',
      to: 'three',
    };
    const result = plan(source, request);

    expect(result.outcomes[0]!.status).toBe('writable');
    const newSource = result.newSource!;
    expect(newSource).toBe(source.replace("'one two'", "'three'"));
    // Exactly the inner literal differs, every other byte is identical.
    const range = changedRange(source, newSource);
    expect(source.slice(range.start, range.oldEnd)).toBe('one two');
    expect(newSource.slice(range.start, range.newEnd)).toBe('three');
    expect(
      Buffer.from(newSource)
        .subarray(0, Buffer.byteLength(source.slice(0, range.start)))
        .equals(Buffer.from(source.slice(0, range.start))),
    ).toBe(true);
    // Line-ending style and BOM survive.
    expect(newSource.startsWith('\uFEFF')).toBe(source.startsWith('\uFEFF'));
    expect(newSource.endsWith('\n')).toBe(source.endsWith('\n'));
    expect(newSource.includes('\r\n')).toBe(source.includes('\r\n'));
  });

  it('treats U+2028 and U+2029 as line breaks, as the tagging transform does', () => {
    const source = 'const a = 1;\u2028const b = <div className="x">y</div>;\n';
    const tagged = tagSource(source, { file: FILE });
    const tag = tagged.tags[0]!;
    const result = plan(source, { ...edit(source, '<div', {}), target: { src: tag.src } });
    expect(result.newSource).toBe(source.replace('"x"', '"next"'));
  });

  it('refuses to edit text that does not decode losslessly', async () => {
    const { decodeSourceBytes } = await import('../../src/edits/hash.js');
    expect(decodeSourceBytes(Buffer.from([0x61, 0xff, 0x62]))).toBeNull();
    expect(decodeSourceBytes(Buffer.from('\uFEFFok', 'utf8'))).toBe('\uFEFFok');
  });
});

describe('planEdits: several edits', () => {
  it('applies edits in different elements from one parse', () => {
    const source = [
      'export const A = () => (',
      '  <div className="a" style={{ margin: 1 }}>',
      '    <span className="long long long long">x</span>',
      '  </div>',
      ');',
      '',
    ].join('\n');
    const result = plan(
      source,
      edit(source, '<div', { id: 'a', to: 'a-much-longer-class-name' }),
      edit(source, '<div', { id: 'b', kind: 'style', name: 'margin', to: 100 }),
      edit(source, '<span', { id: 'c', to: 's' }),
    );
    expect(result.outcomes.map((o) => o.status)).toEqual(['writable', 'writable', 'writable']);
    expect(result.newSource).toBe(
      [
        'export const A = () => (',
        '  <div className="a-much-longer-class-name" style={{ margin: 100 }}>',
        '    <span className="s">x</span>',
        '  </div>',
        ');',
        '',
      ].join('\n'),
    );
    expect(result.splices.map((s) => s.start)).toEqual(
      [...result.splices.map((s) => s.start)].sort((a, b) => a - b),
    );
  });

  it('refuses a second edit to the same literal as overlapping', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(
      source,
      edit(source, '<div', { id: 'first', to: 'one' }),
      edit(source, '<div', { id: 'second', to: 'two' }),
    );
    expect(result.outcomes[0]!.status).toBe('writable');
    expect(result.outcomes[1]).toMatchObject({ status: 'readonly', code: 'overlap' });
    expect(result.newSource).toBe('const A = () => <div className="one">x</div>;\n');
  });

  it('keeps a writable edit when another one in the plan is read-only', () => {
    const source = 'const A = () => <div className="a"><i className={cn("b")} /></div>;\n';
    const result = plan(
      source,
      edit(source, '<div', { id: 'ok', to: 'new' }),
      edit(source, '<i', { id: 'no', to: 'new' }),
    );
    expect(result.outcomes.map((o) => o.status)).toEqual(['writable', 'readonly']);
    expect(result.newSource).toContain('className="new"');
    expect(result.newSource).toContain('cn("b")');
  });
});

describe('planEdits: refusals for the whole file', () => {
  it('reports a parse error for every edit and writes nothing', () => {
    const source = 'const A = () => <div className="a">;\n';
    const result = planEdits({
      source,
      file: FILE,
      edits: [
        {
          id: 'e',
          file: FILE,
          target: { src: `${FILE}:1:17` },
          kind: 'className',
          name: 'className',
          from: null,
          to: 'b',
        },
      ],
    });
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'parse-error' });
    expect(result.newSource).toBeUndefined();
  });

  it('refuses a file over 2 MB', () => {
    const source = `const A = () => <div className="a">x</div>;\n${'// padding\n'.repeat(200_000)}`;
    expect(Buffer.byteLength(source)).toBeGreaterThan(2 * 1024 * 1024);
    const result = plan(source, edit(source, '<div', {}));
    expect(result.outcomes[0]).toMatchObject({ status: 'readonly', code: 'file-too-large' });
  });

  it('returns the base hash of the parsed text', () => {
    const source = 'const A = () => <div className="a">x</div>;\n';
    const result = plan(source, edit(source, '<div', {}));
    expect(result.baseHash).toBe(sha256Hex(source));
    expect(result.newHash).toBe(sha256Hex(result.newSource!));
    expect(result.newHash).not.toBe(result.baseHash);
  });
});

describe('planEdits: diff', () => {
  it('produces a diff that applies to the old text and gives the new text', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `// line ${i}`);
    const source = `${lines.join('\n')}\nexport const A = () => <div className="a">x</div>;\n${lines.join('\n')}`;
    const result = plan(source, edit(source, '<div', { to: 'b c' }));

    expect(result.diff!.additions).toBe(1);
    expect(result.diff!.deletions).toBe(1);
    expect(applyUnifiedDiff(source, result.diff!)).toBe(result.newSource);
    expect(result.diff!.text).toContain('-export const A = () => <div className="a">x</div>;');
    expect(result.diff!.text).toContain('+export const A = () => <div className="b c">x</div>;');
  });

  it('matches a golden unified diff', () => {
    const source =
      '//a\n//b\n//c\n//d\nconst A = <div className="x" />;\n//e\n//f\n//g\n//h\n//i\n';
    const result = plan(source, edit(source, '<div', { to: 'y' }));
    expect(result.diff!.text).toBe(
      [
        '--- a/src/Button.tsx',
        '+++ b/src/Button.tsx',
        '@@ -2,7 +2,7 @@',
        ' //b',
        ' //c',
        ' //d',
        '-const A = <div className="x" />;',
        '+const A = <div className="y" />;',
        ' //e',
        ' //f',
        ' //g',
        '',
      ].join('\n'),
    );
  });
});
