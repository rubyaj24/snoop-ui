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
        <div className="p-4 bg-red-50 border border-red-200 rounded-md">
          <p className="text-red-600 font-semibold">
            Error caught by boundary:{' '}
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
      <p className="text-sm text-muted-foreground mb-2">
        <code>BrokenComponent</code> throws during render, caught by
        <code>ErrorBoundary</code>:
      </p>
      <ErrorBoundary fallback={<div>Something went wrong</div>}>
        <BrokenComponent />
      </ErrorBoundary>
      <p className="mt-2 text-sm text-muted-foreground">
        Snoop will report <strong>render/error</strong> for the error boundary
        element.
      </p>
    </div>
  );
}