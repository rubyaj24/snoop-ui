import { describe, expect, it } from 'vitest';
// @ts-expect-error The script is plain ESM without type declarations.
import { renderDownloadsSvg } from '../../scripts/downloads-chart.mjs';

type Range = {
  start: string;
  end: string;
  package: string;
  downloads: { day: string; downloads: number }[];
};
const render = renderDownloadsSvg as (data: Range) => string;

function range(counts: number[], pkg = 'snoop-ui'): Range {
  return {
    start: '2026-01-01',
    end: '2026-01-05',
    package: pkg,
    downloads: counts.map((downloads, i) => ({ day: `2026-01-0${i + 1}`, downloads })),
  };
}

describe('downloads chart', () => {
  it('renders an accessible SVG with title, total, max and date labels', () => {
    const svg = render(range([1, 5, 0, 1200, 3]));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('<title id="t">snoop-ui daily npm downloads (last 90 days)</title>');
    expect(svg).toContain('Total: 1,209');
    expect(svg).toContain('>1,200</text>');
    expect(svg).toContain('>2026-01-01</text>');
    expect(svg).toContain('>2026-01-05</text>');
    expect(svg).toContain('prefers-color-scheme: dark');
    expect(svg.match(/class="bar"/g)).toHaveLength(4);
  });

  it('is deterministic', () => {
    expect(render(range([1, 2, 3]))).toBe(render(range([1, 2, 3])));
  });

  it('handles empty data', () => {
    const svg = render({
      start: '2026-01-01',
      end: '2026-01-02',
      package: 'snoop-ui',
      downloads: [],
    });
    expect(svg).toContain('Total: 0');
    expect(svg).not.toContain('class="bar"');
  });

  it('draws no bars when every day is zero', () => {
    const svg = render(range([0, 0, 0]));
    expect(svg).toContain('Total: 0');
    expect(svg).not.toContain('class="bar"');
  });

  it('escapes XML in the package name', () => {
    const svg = render(range([1], '<a&"b>'));
    expect(svg).toContain('&lt;a&amp;&quot;b&gt; daily npm downloads');
    expect(svg).not.toContain('<a&');
  });

  it('rejects malformed data', () => {
    expect(() => render({ nope: true } as unknown as Range)).toThrow();
  });

  it('rejects an invalid response shape with a clear error', () => {
    const bad = { ...range([1]), downloads: [{ day: '2026-01-01', downloads: -3 }] };
    expect(() => render(bad)).toThrow(/Unexpected response shape.*downloads\.0\.downloads/);
    expect(() => render({ nope: true } as unknown as Range)).toThrow(/Unexpected response shape/);
  });
});
