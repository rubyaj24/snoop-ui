import { describe, expect, it } from 'vitest';
import { applyUnifiedDiff, createUnifiedDiff } from '../../src/edits/diff.js';

const diff = (a: string, b: string, context?: number) =>
  createUnifiedDiff(a, b, { file: 'f.tsx', ...(context === undefined ? {} : { context }) });

describe('createUnifiedDiff', () => {
  it('returns no hunks and no text for identical input', () => {
    const result = diff('a\nb\n', 'a\nb\n');
    expect(result).toMatchObject({ hunks: [], additions: 0, deletions: 0, text: '' });
  });

  it('renders a change with three lines of context', () => {
    const a = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].join('\n') + '\n';
    const b = a.replace('5\n', 'five\n');
    expect(diff(a, b).text).toBe(
      [
        '--- a/f.tsx',
        '+++ b/f.tsx',
        '@@ -2,7 +2,7 @@',
        ' 2',
        ' 3',
        ' 4',
        '-5',
        '+five',
        ' 6',
        ' 7',
        ' 8',
        '',
      ].join('\n'),
    );
  });

  it('merges changes whose context touches and splits distant ones', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `l${i}`);
    const a = `${lines.join('\n')}\n`;
    const near = lines.map((l, i) => (i === 10 || i === 15 ? `${l}!` : l)).join('\n') + '\n';
    const far = lines.map((l, i) => (i === 5 || i === 30 ? `${l}!` : l)).join('\n') + '\n';
    expect(diff(a, near).hunks).toHaveLength(1);
    expect(diff(a, far).hunks).toHaveLength(2);
  });

  it('handles pure insertions and deletions, including at the ends', () => {
    expect(diff('a\nb\n', 'a\nx\nb\n')).toMatchObject({ additions: 1, deletions: 0 });
    expect(diff('a\nx\nb\n', 'a\nb\n')).toMatchObject({ additions: 0, deletions: 1 });
    expect(diff('', 'a\n').text).toContain('@@ -0,0 +1 @@');
    expect(diff('a\n', '').text).toContain('@@ -1 +0,0 @@');
  });

  it('notes a missing trailing newline and counts it as a change', () => {
    const result = diff('a\nb', 'a\nb\n');
    expect(result).toMatchObject({ additions: 1, deletions: 1 });
    expect(result.text).toContain('\\ No newline at end of file');
    expect(applyUnifiedDiff('a\nb', result)).toBe('a\nb\n');
  });

  it('keeps CR in the text of CRLF lines so line endings round-trip', () => {
    const a = 'a\r\nb\r\nc\r\n';
    const b = 'a\r\nB\r\nc\r\n';
    const result = diff(a, b);
    expect(result.hunks[0]!.lines.find((l) => l.type === 'add')!.text).toBe('B\r');
    expect(applyUnifiedDiff(a, result)).toBe(b);
  });

  it('reports a CRLF to LF conversion as a change', () => {
    expect(diff('a\r\n', 'a\n')).toMatchObject({ additions: 1, deletions: 1 });
  });

  it('numbers lines on both sides', () => {
    const lines = diff('a\nb\nc\n', 'a\nx\ny\nc\n').hunks[0]!.lines;
    expect(lines.map((l) => [l.type, l.oldLine, l.newLine])).toEqual([
      ['context', 1, 1],
      ['remove', 2, undefined],
      ['add', undefined, 2],
      ['add', undefined, 3],
      ['context', 3, 4],
    ]);
  });

  it('round-trips many random edits through applyUnifiedDiff', () => {
    let seed = 42;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let round = 0; round < 200; round += 1) {
      const a = Array.from(
        { length: Math.floor(random() * 25) },
        () => `x${Math.floor(random() * 6)}`,
      );
      const b = a.filter(() => random() > 0.25);
      for (let i = 0; i < 3; i += 1)
        b.splice(Math.floor(random() * (b.length + 1)), 0, `n${Math.floor(random() * 4)}`);
      const end = random() > 0.5 ? '\n' : '';
      const oldText = a.length === 0 ? '' : a.join('\n') + end;
      const newText = b.length === 0 ? '' : b.join('\n') + (random() > 0.5 ? '\n' : '');
      const result = diff(oldText, newText, Math.floor(random() * 4));
      expect(applyUnifiedDiff(oldText, result), `round ${round}`).toBe(newText);
    }
  });

  it('falls back to one replacement for a huge rewritten region', () => {
    const a = Array.from({ length: 2500 }, (_, i) => `a${i}`).join('\n') + '\n';
    const b = Array.from({ length: 2500 }, (_, i) => `b${i}`).join('\n') + '\n';
    const result = diff(a, b);
    expect(result).toMatchObject({ additions: 2500, deletions: 2500 });
    expect(applyUnifiedDiff(a, result)).toBe(b);
  });
});

describe('applyUnifiedDiff', () => {
  it('throws when the old text is not what the diff was made from', () => {
    const result = diff('a\nb\nc\n', 'a\nB\nc\n');
    expect(() => applyUnifiedDiff('a\nz\nc\n', result)).toThrow(/does not apply/);
    expect(() => applyUnifiedDiff('a\n', result)).toThrow(/does not apply/);
  });
});
