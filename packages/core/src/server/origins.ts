/**
 * Origin allow-list helpers shared by the HTTP middleware and the WebSocket
 * bridge. Only exact origins match; there is no wildcard.
 */

/** Normalizes an origin string to `scheme://host[:port]`, or undefined when invalid. */
export function normalizeOrigin(value: string): string | undefined {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function createOriginSet(origins: readonly string[] | undefined): ReadonlySet<string> {
  const set = new Set<string>();
  for (const origin of origins ?? []) {
    const normalized = normalizeOrigin(origin);
    if (normalized) set.add(normalized);
  }
  return set;
}
