import { describe, expect, it, vi } from 'vitest';
import {
  createLazyLoader,
  describeLoadError,
  isStaleChunkError,
} from '../../src/client/lazy-model.js';

const flush = () => new Promise((done) => setTimeout(done, 0));

describe('createLazyLoader', () => {
  it('does not load until started, then loads once', async () => {
    const load = vi.fn(() => Promise.resolve('view'));
    const loader = createLazyLoader(load);
    expect(loader.state()).toEqual({ status: 'idle' });
    expect(load).not.toHaveBeenCalled();

    loader.start();
    expect(loader.state()).toEqual({ status: 'loading' });
    loader.start();
    await flush();

    expect(loader.state()).toEqual({ status: 'ready', value: 'view' });
    loader.start();
    loader.retry();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reports a plain error and stays failed until retry', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValue('ok');
    const loader = createLazyLoader(load);
    loader.start();
    await flush();

    const failed = loader.state();
    expect(failed.status).toBe('error');
    expect(failed.status === 'error' && failed.message).toContain('Failed to fetch');
    loader.start();
    expect(load).toHaveBeenCalledTimes(1);

    loader.retry();
    expect(loader.state()).toEqual({ status: 'loading' });
    await flush();
    expect(loader.state()).toEqual({ status: 'ready', value: 'ok' });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('turns a synchronous throw into an error state', () => {
    const loader = createLazyLoader<string>(() => {
      throw new Error('boom');
    });
    loader.start();
    expect(loader.state().status).toBe('error');
  });

  it('notifies subscribers on each change until they unsubscribe', async () => {
    const loader = createLazyLoader(() => Promise.resolve(1));
    const listener = vi.fn();
    const unsubscribe = loader.subscribe(listener);
    loader.start();
    await flush();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    loader.retry();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('describes a non-Error rejection without a detail', () => {
    expect(describeLoadError('nope')).toBe(
      'This view could not be loaded. Is the dev server still running?',
    );
  });

  it('says Snoop was updated when a chunk is gone after a rebuild', async () => {
    const gone = new TypeError(
      'Failed to fetch dynamically imported module: http://localhost/ui/assets/diff-page-abc.js',
    );
    expect(isStaleChunkError(gone)).toBe(true);
    expect(isStaleChunkError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunkError(new Error('boom'))).toBe(false);
    expect(isStaleChunkError('nope')).toBe(false);
    expect(describeLoadError(gone)).toBe('Snoop was updated. Reload the page to load this view.');

    const loader = createLazyLoader(() => Promise.reject(gone));
    loader.start();
    await flush();
    const state = loader.state();
    expect(state.status === 'error' && state.stale).toBe(true);
    expect(state.status === 'error' && state.message).not.toContain('dev server');
  });
});
