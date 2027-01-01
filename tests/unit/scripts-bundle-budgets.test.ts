import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  format,
  initialScriptNames,
  kb,
  measure,
  summary,
  // @ts-expect-error The script is plain ESM without type declarations.
} from '../../packages/core/scripts/bundle-budgets.mjs';

type Budget = { name: string; maxRaw: number; maxGzip?: number };
type Result = { raw: number; gzip: number; sizes: { file: string; raw: number }[] };

const evaluateBudget = evaluate as (budget: Budget, result: Result) => string[];
const initialNames = initialScriptNames as (html: string) => string[];
const measureFiles = measure as (files: string[], contents: Map<string, Buffer>) => Result;
const summarize = summary as (budget: Budget, result: Result, problems: string[]) => string;
const formatBytes = format as (bytes: number) => string;
const kilobytes = kb as (value: number) => number;

describe('initialScriptNames', () => {
  it('lists the entry script and modulepreload chunks, not stylesheets or lazy chunks', () => {
    const html = `<!doctype html><head>
      <script type="module" crossorigin src="/__snoop/assets/index-AAA.js"></script>
      <link rel="modulepreload" crossorigin href="/__snoop/assets/vendor-BBB.js">
      <link rel="stylesheet" crossorigin href="/__snoop/assets/index-CCC.css">
    </head>`;
    expect(initialNames(html)).toEqual(['index-AAA.js', 'vendor-BBB.js']);
  });

  it('does not count a lazy chunk that only the entry script imports dynamically', () => {
    // Vite lists the entry and its static imports. A chunk reached through
    // import() (Diff, Usage, Cascade, Impact) is absent from the HTML, so it
    // counts toward the total budget only.
    const html = `<head>
      <script type="module" crossorigin src="/__snoop/assets/index-AAA.js"></script>
      <link rel="modulepreload" crossorigin href="/__snoop/assets/preload-helper-DDD.js">
    </head>`;
    const names = initialNames(html);
    expect(names).not.toContain('diff-page-EEE.js');
    expect(names).toEqual(['index-AAA.js', 'preload-helper-DDD.js']);
  });

  it('returns nothing for a page without scripts', () => {
    expect(initialNames('<html><body></body></html>')).toEqual([]);
  });
});

describe('budget evaluation', () => {
  const contents = new Map([
    ['a.js', Buffer.from('a'.repeat(3000))],
    ['b.js', Buffer.from('b'.repeat(2000))],
  ]);

  it('sums raw and gzip bytes across files', () => {
    const result = measureFiles(['a.js', 'b.js'], contents);
    expect(result.raw).toBe(5000);
    expect(result.gzip).toBe(
      gzipSync(contents.get('a.js') as Buffer).byteLength +
        gzipSync(contents.get('b.js') as Buffer).byteLength,
    );
    expect(result.sizes.map((entry) => entry.file)).toEqual(['a.js', 'b.js']);
  });

  it('passes under both limits and reports headroom', () => {
    const result = measureFiles(['a.js'], contents);
    const budget = { name: 'x', maxRaw: kilobytes(4), maxGzip: kilobytes(1) };
    const problems = evaluateBudget(budget, result);
    expect(problems).toEqual([]);
    expect(summarize(budget, result, problems)).toContain('ok');
  });

  it('fails when the raw size is over budget', () => {
    const result = measureFiles(['a.js', 'b.js'], contents);
    const problems = evaluateBudget({ name: 'x', maxRaw: kilobytes(4) }, result);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('raw is over');
    expect(summarize({ name: 'x', maxRaw: kilobytes(4) }, result, problems)).toContain('FAIL');
  });

  it('fails when only the gzip size is over budget', () => {
    let seed = 12345;
    const noisy = Buffer.from(
      Array.from({ length: 4000 }, () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return (seed >> 8) % 256;
      }),
    );
    const result = measureFiles(['n.js'], new Map([['n.js', noisy]]));
    const problems = evaluateBudget(
      { name: 'x', maxRaw: kilobytes(10), maxGzip: kilobytes(1) },
      result,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('gzip is over');
  });

  it('formats kilobytes with one decimal', () => {
    expect(formatBytes(1536)).toBe('1.5 kB');
  });
});
