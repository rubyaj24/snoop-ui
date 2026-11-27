import { useState, Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? (
        <div
          style={{
            padding: 'var(--space-4)',
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
          }}
          data-snoop-error-boundary="true"
        >
          <p style={{ color: 'var(--color-danger)' }}>
            <strong>Error caught by boundary:</strong>{' '}
            {this.state.error?.message}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

function BrokenComponent() {
  throw new Error('Intentional render error for demo');
}

export function RenderErrorDemo() {
  return (
    <div>
      <p>
        <code>BrokenComponent</code> throws during render, caught by
        <code>ErrorBoundary</code>:
      </p>
      <ErrorBoundary fallback={<div>Something went wrong</div>}>
        <BrokenComponent />
      </ErrorBoundary>
      <p style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
        Snoop will report <strong>render/error</strong> for the error boundary
        element.
      </p>
    </div>
  );
}