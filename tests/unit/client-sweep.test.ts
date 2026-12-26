import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPassiveRecorder,
  createSettler,
  discoverLinks,
  mergeFindings,
  nextRoutes,
  normalizeRoute,
  planRouteResult,
  routeChips,
  type DocumentLike,
} from '../../src/client/sweep.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';

const origin = 'http://localhost:5173';

function diag(code: string, fingerprint: string, file = 'src/App.tsx'): Diagnostic {
  return {
    code,
    severity: 'warning',
    confidence: 'high',
    file,
    range: { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } },
    message: 'message',
    fingerprint,
  } as unknown as Diagnostic;
}

function doc(anchors: Array<{ href?: string; target?: string; download?: boolean }>): DocumentLike {
  return {
    baseURI: `${origin}/docs/`,
    querySelectorAll: () =>
      anchors.map((a) => ({
        getAttribute: (name: string) =>
          name === 'href' ? (a.href ?? null) : name === 'target' ? (a.target ?? null) : null,
        hasAttribute: (name: string) => name === 'download' && a.download === true,
      })),
  };
}

describe('normalizeRoute', () => {
  it('strips hash and query and the trailing slash', () => {
    expect(normalizeRoute('/pricing/?plan=pro#top', origin)).toBe('/pricing');
    expect(normalizeRoute(`${origin}/`, origin)).toBe('/');
    expect(normalizeRoute('/a/b.html', origin)).toBe('/a/b.html');
  });

  it('rejects other origins, non-http schemes and non-HTML files', () => {
    expect(normalizeRoute('https://example.com/x', origin)).toBeUndefined();
    expect(normalizeRoute('mailto:a@b.co', origin)).toBeUndefined();
    expect(normalizeRoute('tel:123', origin)).toBeUndefined();
    expect(normalizeRoute('/file.pdf', origin)).toBeUndefined();
    expect(normalizeRoute('#section', origin)).toBeUndefined();
    expect(normalizeRoute('', origin)).toBeUndefined();
  });
});

describe('discoverLinks', () => {
  it('keeps same-origin page links in document order without duplicates', () => {
    const found = discoverLinks(
      doc([
        { href: '/pricing' },
        { href: '/pricing/#faq' },
        { href: 'about' },
        { href: '/docs/guide?x=1' },
      ]),
      origin,
    );
    expect(found).toEqual(['/pricing', '/docs/about', '/docs/guide']);
  });

  it('skips downloads, new-tab links, external links and non-page files', () => {
    const found = discoverLinks(
      doc([
        { href: '/report', download: true },
        { href: '/blank', target: '_blank' },
        { href: 'https://example.com/' },
        { href: 'mailto:a@b.co' },
        { href: '/logo.png' },
        { href: '/ok', target: '_self' },
      ]),
      origin,
    );
    expect(found).toEqual(['/ok']);
  });
});

describe('nextRoutes', () => {
  it('dedupes, skips visited and respects the cap', () => {
    const visited = new Set(['/']);
    expect(nextRoutes(['/', '/a', '/a', '/b', '/c'], visited, 3)).toEqual(['/a', '/b']);
    expect(nextRoutes(['/a'], new Set(['/', '/x', '/y']), 3)).toEqual([]);
  });
});

describe('mergeFindings', () => {
  it('merges the same code and fingerprint across routes and keeps distinct ones', () => {
    const merged = mergeFindings(
      new Map([
        ['/pricing', [diag('layout/overflow', 'a'), diag('image/failed', 'b')]],
        ['/', [diag('layout/overflow', 'a')]],
      ]),
    );
    expect(merged).toHaveLength(2);
    const overflow = merged.find((f) => f.diagnostic.code === 'layout/overflow');
    expect(overflow?.routes).toEqual(['/', '/pricing']);
    expect(merged.find((f) => f.diagnostic.code === 'image/failed')?.routes).toEqual(['/pricing']);
  });

  it('is deterministic regardless of insertion order', () => {
    const a = new Map([
      ['/b', [diag('x/y', '1', 'src/B.tsx')]],
      ['/a', [diag('x/y', '2', 'src/A.tsx')]],
    ]);
    const b = new Map([...a].reverse());
    expect(mergeFindings(a)).toEqual(mergeFindings(b));
  });
});

describe('routeChips', () => {
  it('shows a limited number of chips and a remainder', () => {
    expect(routeChips(['/', '/a', '/b', '/c'])).toEqual({ shown: ['/', '/a'], more: 2 });
    expect(routeChips(['/'])).toEqual({ shown: ['/'], more: 0 });
  });
});

describe('createSettler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('settles after the quiet window and restarts it on each bump', async () => {
    const settler = createSettler(800, 10_000);
    const result = vi.fn();
    void settler.done.then(result);

    settler.bump();
    await vi.advanceTimersByTimeAsync(700);
    settler.bump();
    await vi.advanceTimersByTimeAsync(700);
    expect(result).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(result).toHaveBeenCalledWith('settled');
  });

  it('times out when no elements ever arrive', async () => {
    const settler = createSettler(800, 10_000);
    const result = vi.fn();
    void settler.done.then(result);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(result).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toHaveBeenCalledWith('timeout');
  });

  it('times out when messages keep arriving', async () => {
    const settler = createSettler(800, 3_000);
    const result = vi.fn();
    void settler.done.then(result);
    for (let i = 0; i < 10; i += 1) {
      settler.bump();
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(result).toHaveBeenCalledWith('timeout');
  });

  it('can be cancelled', async () => {
    const settler = createSettler(800, 10_000);
    settler.cancel();
    await expect(settler.done).resolves.toBe('cancelled');
  });
});

describe('createPassiveRecorder', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(busy = false) {
    let route: string | undefined = '/a';
    const commit = vi.fn();
    const recorder = createPassiveRecorder<string>({
      readRoute: () => route,
      commit,
      isBusy: () => busy,
      settleMs: () => 800,
    });
    return {
      recorder,
      commit,
      navigate: (next: string) => {
        route = next;
      },
    };
  }

  it('commits the route the elements arrived on once quiet', () => {
    const { recorder, commit } = setup();
    recorder.observe(['x']);
    vi.advanceTimersByTime(800);
    expect(commit).toHaveBeenCalledWith('/a', ['x']);
  });

  it('drops elements when the iframe navigated before the timer fired', () => {
    const { recorder, commit, navigate } = setup();
    recorder.observe(['old']);
    navigate('/b');
    vi.advanceTimersByTime(800);
    expect(commit).not.toHaveBeenCalled();

    recorder.observe(['new']);
    vi.advanceTimersByTime(800);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith('/b', ['new']);
  });

  it('skips empty, unreadable and busy states and can be cancelled', () => {
    const { recorder, commit } = setup();
    recorder.observe([]);
    vi.advanceTimersByTime(800);
    recorder.observe(['x']);
    recorder.cancel();
    vi.advanceTimersByTime(800);
    expect(commit).not.toHaveBeenCalled();

    const busy = setup(true);
    busy.recorder.observe(['x']);
    vi.advanceTimersByTime(800);
    expect(busy.commit).not.toHaveBeenCalled();
  });
});

describe('planRouteResult', () => {
  it('commits a route that did not redirect', () => {
    expect(planRouteResult('/a', '/a', new Set())).toEqual({ target: '/a', commit: true });
  });

  it('commits the first route to reach a redirect target and records the redirect', () => {
    expect(planRouteResult('/old', '/new', new Set())).toEqual({
      target: '/new',
      commit: true,
      redirectedTo: '/new',
    });
  });

  it('does not overwrite a route that an earlier redirect already committed', () => {
    expect(planRouteResult('/old-2', '/new', new Set(['/new']))).toEqual({
      target: '/new',
      commit: false,
      redirectedTo: '/new',
    });
  });
});
