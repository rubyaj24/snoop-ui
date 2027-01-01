/**
 * A tiny loader for code that is fetched on demand (a dynamic `import()`).
 * Pure and DOM-free so the loading, error and retry behaviour is unit tested.
 *
 * A successful load is kept for the page's lifetime. A failed load is kept as
 * an error until `retry()` runs the loader again.
 */
export type LazyState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; message: string };

export interface LazyLoader<T> {
  state(): LazyState<T>;
  /** Start loading once. A no-op while loading, after success, or after a failure. */
  start(): void;
  /** Load again after a failure. A no-op in any other state. */
  retry(): void;
  /** Called on every state change. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export function createLazyLoader<T>(load: () => Promise<T>): LazyLoader<T> {
  let current: LazyState<T> = { status: 'idle' };
  const listeners = new Set<() => void>();

  const set = (next: LazyState<T>) => {
    current = next;
    for (const listener of [...listeners]) listener();
  };

  const run = () => {
    set({ status: 'loading' });
    let pending: Promise<T>;
    try {
      pending = load();
    } catch (error) {
      set({ status: 'error', message: describeLoadError(error) });
      return;
    }
    pending.then(
      (value) => set({ status: 'ready', value }),
      (error: unknown) => set({ status: 'error', message: describeLoadError(error) }),
    );
  };

  return {
    state: () => current,
    start() {
      if (current.status === 'idle') run();
    },
    retry() {
      if (current.status === 'error') run();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function describeLoadError(error: unknown): string {
  const detail = error instanceof Error && error.message ? ` (${error.message})` : '';
  return `This view could not be loaded${detail}. Is the dev server still running?`;
}
