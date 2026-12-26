import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from '../../src/client/api.js';
import {
  detailWaitMessage,
  detailWaitState,
  explorerListState,
  reconnectDelay,
  waitingForPreview,
} from '../../src/client/stuck.js';
import { usageViewCounts } from '../../src/client/usage.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchWithTimeout', () => {
  it('rejects with a plain message when the server never answers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_input: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const pending = fetchWithTimeout('/__snoop/manifest', {}, 2000);
    const assertion = expect(pending).rejects.toThrow('did not answer within 2 seconds');
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;
  });

  it('returns the response when the server answers in time', async () => {
    const response = new Response('{}');
    vi.stubGlobal('fetch', () => Promise.resolve(response));
    await expect(fetchWithTimeout('/x')).resolves.toBe(response);
  });

  it('passes other errors through', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    await expect(fetchWithTimeout('/x')).rejects.toThrow('offline');
  });
});

describe('reconnectDelay', () => {
  it('backs off and caps', () => {
    expect([0, 1, 2, 3, 4, 5, 50].map(reconnectDelay)).toEqual([
      1500, 3000, 6000, 12000, 15000, 15000, 15000,
    ]);
  });
});

describe('detail wait', () => {
  it('distinguishes reading, missing, and timed out', () => {
    expect(detailWaitState({ missing: false, timedOut: false })).toBe('reading');
    expect(detailWaitState({ missing: false, timedOut: true })).toBe('timeout');
    expect(detailWaitState({ missing: true, timedOut: true })).toBe('missing');
    expect(detailWaitMessage('reading', 'Card')).toBe('Reading element styles…');
    expect(detailWaitMessage('missing', 'Card')).toContain('Card is not rendered');
    expect(detailWaitMessage('timeout', 'Card')).toContain('did not send element styles');
  });
});

describe('waitingForPreview', () => {
  it('adds a hint, including the Next.js layout script, after the delay', () => {
    expect(waitingForPreview('canvas', false)).toBe('Waiting for the canvas to connect.');
    const hint = waitingForPreview('canvas', true);
    expect(hint).toContain('dev server is running');
    expect(hint).toContain('root layout');
  });
});

describe('explorerListState', () => {
  it('reads as scanning until a scan finishes', () => {
    expect(explorerListState(false, 'idle', 0)).toBe('scanning');
    expect(explorerListState(true, 'idle', 0)).toBe('scanning');
    expect(explorerListState(true, 'scanning', 0)).toBe('scanning');
    expect(explorerListState(true, 'ready', 0)).toBe('empty');
    expect(explorerListState(true, 'scanning', 3)).toBe('list');
  });
});

describe('usageViewCounts', () => {
  const totals = { components: 10, dead: 4, unusedExports: 3 };
  const visible = [{ dead: true }, { dead: false }];

  it('uses the manifest totals without a search', () => {
    expect(usageViewCounts('  ', totals, visible, [1])).toEqual({
      clusters: 10,
      dead: 4,
      exports: 3,
    });
  });

  it('counts the filtered lists when searching', () => {
    expect(usageViewCounts('card', totals, visible, [1])).toEqual({
      clusters: 2,
      dead: 1,
      exports: 1,
    });
  });
});
