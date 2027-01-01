import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { createLazyLoader, type LazyLoader } from './lazy-model.js';

/**
 * Wrap a component that lives in its own chunk. The chunk is requested the
 * first time the wrapper renders, not at page load. It shows a calm loading
 * line meanwhile, and a plain error with a Retry button if the fetch fails.
 * Plain preact/hooks only: this does not pull in preact/compat.
 */
export function lazyView<P extends object>(
  load: () => Promise<ComponentType<P>>,
  label: string,
): ComponentType<P> {
  const loader: LazyLoader<ComponentType<P>> = createLazyLoader(load);

  return function LazyView(props: P) {
    const [, rerender] = useState(0);

    useEffect(() => {
      const unsubscribe = loader.subscribe(() => rerender((n) => n + 1));
      loader.start();
      // The loader may have settled between render and subscribe.
      rerender((n) => n + 1);
      return unsubscribe;
    }, []);

    const state = loader.state();
    if (state.status === 'ready') {
      const View = state.value;
      return <View {...props} />;
    }
    if (state.status === 'error') {
      return (
        <div class="lazy-view is-error" role="alert">
          <span>{state.message}</span>
          <button type="button" class="btn" onClick={() => loader.retry()}>
            Retry
          </button>
          {state.stale && (
            <button type="button" class="btn" onClick={() => location.reload()}>
              Reload
            </button>
          )}
        </div>
      );
    }
    return (
      <div class="lazy-view" role="status" aria-live="polite">
        Loading {label}…
      </div>
    );
  };
}
