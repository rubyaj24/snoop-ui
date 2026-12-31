import React, { useState } from 'react';

class PostErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      // Snoop reports render/error for the element marked as the fallback.
      return (
        <p data-snoop-error-boundary="true" className="mt-2 text-sm text-error-600">
          Translation is unavailable right now.
        </p>
      );
    }
    return this.props.children;
  }
}

function Translator() {
  const [requested, setRequested] = useState(false);
  if (requested) {
    // INTENTIONAL: a render error the boundary catches (render/error).
    throw new Error('[snoop demo] the translation service is not configured');
  }
  return (
    <button type="button" className="btn btn-ghost text-xs" onClick={() => setRequested(true)}>
      Translate post
    </button>
  );
}

/** Translate link under a post. Clicking it throws on purpose. */
export function TranslatePost() {
  return (
    <PostErrorBoundary>
      <Translator />
    </PostErrorBoundary>
  );
}
