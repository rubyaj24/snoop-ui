import { gzipSync } from 'node:zlib';

/**
 * Pure helpers for `check-bundle-size.mjs`, kept separate so they can be unit
 * tested without a build.
 */
export const kilobyte = 1024;

export function kb(value) {
  return value * kilobyte;
}

export function format(bytes) {
  return `${(bytes / kilobyte).toFixed(1)} kB`;
}

/**
 * The scripts that `/ui` loads on first paint: `<script src>` and
 * `<link rel="modulepreload">` targets in the built `index.html`, as file names
 * relative to the assets directory. Lazy chunks (dynamic `import()`) are not
 * listed in the HTML, so they only count toward the total budget.
 */
export function initialScriptNames(html) {
  const names = new Set();
  const tags = html.match(/<(?:script|link)\b[^>]*>/gi) ?? [];

  for (const tag of tags) {
    const isScript = /^<script\b/i.test(tag);
    const isPreload = /\brel=["']?modulepreload["']?/i.test(tag);
    if (!isScript && !isPreload) continue;

    const target = /\b(?:src|href)=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!target) continue;

    const file = target.split(/[?#]/)[0]?.split('/').pop();
    if (file?.endsWith('.js')) names.add(file);
  }

  return [...names].sort();
}

/** Raw and gzip size of each file, totalled. `contents` maps file name to bytes. */
export function measure(files, contents) {
  let raw = 0;
  let gzip = 0;
  const sizes = [];

  for (const file of files) {
    const bytes = contents.get(file);
    const fileRaw = bytes.byteLength;
    raw += fileRaw;
    gzip += gzipSync(bytes).byteLength;
    sizes.push({ file, raw: fileRaw });
  }

  return { raw, gzip, sizes };
}

/**
 * Compare a measurement with a budget. Both the raw and the gzip limit are
 * enforced when present. Returns plain-language problems (empty when it fits).
 */
export function evaluate(budget, result) {
  const problems = [];

  if (result.raw > budget.maxRaw) {
    problems.push(
      `${format(result.raw)} raw is over the ${format(budget.maxRaw)} budget by ${format(result.raw - budget.maxRaw)}`,
    );
  }

  if (budget.maxGzip !== undefined && result.gzip > budget.maxGzip) {
    problems.push(
      `${format(result.gzip)} gzip is over the ${format(budget.maxGzip)} budget by ${format(result.gzip - budget.maxGzip)}`,
    );
  }

  return problems;
}

export function summary(budget, result, problems) {
  const gzipLimit = budget.maxGzip === undefined ? '' : ` / ${format(budget.maxGzip)}`;
  const headroom = `${format(Math.max(0, budget.maxRaw - result.raw))} headroom`;
  const status = problems.length > 0 ? 'FAIL' : 'ok';
  return `${budget.name}: ${format(result.raw)} raw, ${format(result.gzip)} gzip (budget ${format(budget.maxRaw)}${gzipLimit}, ${headroom}) ${status}`;
}
