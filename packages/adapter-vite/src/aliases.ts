import { isAbsolute } from 'node:path';

/** Keep string-keyed Vite aliases with absolute targets; RegExp finds are skipped. */
export function collectAliases(alias: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const entries: Array<[unknown, unknown]> = Array.isArray(alias)
    ? alias.map((item): [unknown, unknown] => [
        (item as { find?: unknown }).find,
        (item as { replacement?: unknown }).replacement,
      ])
    : alias && typeof alias === 'object'
      ? Object.entries(alias)
      : [];
  for (const [find, replacement] of entries) {
    if (typeof find === 'string' && typeof replacement === 'string' && isAbsolute(replacement)) {
      out[find] = replacement;
    }
  }
  return out;
}
