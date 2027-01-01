// Renders the daily npm downloads chart shown in the README.
// Usage: node scripts/downloads-chart.mjs --out downloads.svg [--package snoop-ui]
// Runs in CI only (.github/workflows/downloads-chart.yml); it is not shipped in any package.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// zod is a dependency of packages/core, so resolve it from there.
const { z } = createRequire(new URL('../packages/core/package.json', import.meta.url))('zod');

const rangeSchema = z.object({
  start: z.string(),
  end: z.string(),
  package: z.string(),
  downloads: z.array(z.object({ day: z.string(), downloads: z.number().int().nonnegative() })),
});

function parseRange(input) {
  const result = rangeSchema.safeParse(input);
  if (!result.success) {
    throw new Error(
      `Unexpected response shape from the npm downloads API: ${result.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ')}`,
    );
  }
  return result.data;
}

const WIDTH = 720;
const HEIGHT = 200;
const PAD = { left: 48, right: 16, top: 44, bottom: 40 };

export function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Pure renderer: validated npm range data in, SVG string out. */
export function renderDownloadsSvg(input) {
  const data = parseRange(input);
  const days = data.downloads;
  const total = days.reduce((sum, d) => sum + d.downloads, 0);
  const max = days.reduce((m, d) => Math.max(m, d.downloads), 0);
  const name = escapeXml(data.package);
  const title = `${name} daily npm downloads (last 90 days)`;
  const first = days[0]?.day ?? data.start;
  const last = days[days.length - 1]?.day ?? data.end;
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = days.length > 0 ? plotW / days.length : plotW;
  const barW = Math.max(1, slot - 1);
  const bars = days
    .map((d, i) => {
      if (d.downloads === 0 || max === 0) return '';
      const h = Math.max(1, Math.round((d.downloads / max) * plotH * 100) / 100);
      const x = Math.round((PAD.left + i * slot) * 100) / 100;
      const y = Math.round((PAD.top + plotH - h) * 100) / 100;
      return `<rect class="bar" x="${x}" y="${y}" width="${Math.round(barW * 100) / 100}" height="${h}"><title>${escapeXml(d.day)}: ${d.downloads}</title></rect>`;
    })
    .filter(Boolean)
    .join('\n    ');
  const base = PAD.top + plotH;
  const desc = `Bar chart of daily npm downloads for ${name} from ${escapeXml(first)} to ${escapeXml(last)}. Total: ${total}. Peak day: ${max}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="t d">
  <title id="t">${title}</title>
  <desc id="d">${desc}</desc>
  <style>
    .bg { fill: #ffffff; }
    .bar { fill: #2da44e; }
    .axis { stroke: #d0d7de; stroke-width: 1; }
    .text { fill: #57606a; font: 12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .head { fill: #1f2328; font: 600 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }
    @media (prefers-color-scheme: dark) {
      .bg { fill: #0d1117; }
      .bar { fill: #3fb950; }
      .axis { stroke: #30363d; }
      .text { fill: #8b949e; }
      .head { fill: #e6edf3; }
    }
  </style>
  <rect class="bg" width="${WIDTH}" height="${HEIGHT}" rx="6"/>
  <text class="head" x="${PAD.left}" y="24">${title}</text>
  <text class="text" x="${WIDTH - PAD.right}" y="24" text-anchor="end">Total: ${total.toLocaleString('en-US')}</text>
  <line class="axis" x1="${PAD.left}" y1="${base}" x2="${WIDTH - PAD.right}" y2="${base}"/>
  <text class="text" x="${PAD.left - 6}" y="${PAD.top + 4}" text-anchor="end">${max.toLocaleString('en-US')}</text>
  <text class="text" x="${PAD.left - 6}" y="${base}" text-anchor="end">0</text>
  <g>
    ${bars}
  </g>
  <text class="text" x="${PAD.left}" y="${base + 18}">${escapeXml(first)}</text>
  <text class="text" x="${WIDTH - PAD.right}" y="${base + 18}" text-anchor="end">${escapeXml(last)}</text>
</svg>
`;
}

export async function fetchRange(pkg, timeoutMs = 15000) {
  const url = `https://api.npmjs.org/downloads/range/last-90-days/${encodeURIComponent(pkg)}`;
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new Error(`Could not reach the npm downloads API (${url}): ${error.message}`);
  }
  if (!res.ok) throw new Error(`The npm downloads API answered ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  const args = process.argv.slice(2);
  const get = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const out = get('--out');
  if (!out) {
    console.error('Usage: node scripts/downloads-chart.mjs --out <file.svg> [--package snoop-ui]');
    process.exit(2);
  }
  try {
    const svg = renderDownloadsSvg(await fetchRange(get('--package', 'snoop-ui')));
    writeFileSync(resolve(out), svg);
  } catch (error) {
    console.error(`[downloads-chart] ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
