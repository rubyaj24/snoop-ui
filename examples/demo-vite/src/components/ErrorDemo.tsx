import React, { useEffect, useState } from 'react';
import { Card } from './Card';
import { Badge } from './Badge';
import { Button } from './Button';

interface FailingImageProps {
  src: string;
  alt: string;
}

function FailingImage({ src, alt }: FailingImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
      className={`w-full aspect-video rounded-lg object-cover ${failed ? 'opacity-50' : ''}`}
    />
  );
}

function ConsoleErrorComponent() {
  useEffect(() => {
    console.error('Demo console.error from ConsoleErrorComponent');
  }, []);

  return (
    <div className="p-4 bg-gray-50 rounded-lg">
      <p className="text-sm text-gray-700">
        Check browser console — this component logs console.error on mount
      </p>
      <code className="text-xs text-gray-500 block mt-1">
        console.error('Demo console.error...')
      </code>
    </div>
  );
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      // Snoop reports render/error for the element marked as the fallback.
      return <div data-snoop-error-boundary="true">{this.props.fallback}</div>;
    }
    return this.props.children;
  }
}

function ThrowErrorComponent() {
  const [shouldThrow, setShouldThrow] = useState(false);

  if (shouldThrow) {
    throw new Error('Demo render error from ThrowErrorComponent');
  }

  return (
    <div className="p-4 bg-gray-50 rounded-lg">
      <p className="text-sm text-gray-700 mb-3">
        Click to simulate a render error caught by Error Boundary
      </p>
      <Button variant="error" size="sm" onClick={() => setShouldThrow(true)}>
        Throw Render Error
      </Button>
    </div>
  );
}

export function ErrorDemo() {
  return (
    <section aria-labelledby="error-demo-heading">
      <h2 id="error-demo-heading" className="text-2xl font-bold text-gray-900 mb-6">
        Error Detection Demo
      </h2>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Console Error"
          description="console.error captured in component subtree"
        >
          <ConsoleErrorComponent />
          <div className="mt-4 flex gap-2">
            <Badge variant="error">console/error</Badge>
            <Badge variant="error">error</Badge>
          </div>
        </Card>

        <Card
          title="Failed Image Load"
          description="Image with naturalWidth === 0"
        >
          <div className="space-y-3">
            <FailingImage
              src="https://this-domain-definitely-does-not-exist-12345.com/image.jpg"
              alt="This image will fail to load"
            />
            <p className="text-sm text-gray-600">
              Invalid domain → naturalWidth: 0 → triggers image/failed
            </p>
            <div className="flex gap-2">
              <Badge variant="warning">image/failed</Badge>
              <Badge variant="warning">warning</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Render Error (Error Boundary)"
          description="Error caught by React Error Boundary"
        >
          <ErrorBoundary
            fallback={
              <div className="p-4 bg-error-50 border border-error-200 rounded-lg">
                <p className="font-medium text-error-800">Something went wrong</p>
                <p className="text-sm text-error-600 mt-1">
                  Error caught by boundary — triggers render/error
                </p>
              </div>
            }
          >
            <ThrowErrorComponent />
          </ErrorBoundary>
          <div className="mt-4 flex gap-2">
            <Badge variant="error">render/error</Badge>
            <Badge variant="error">error</Badge>
          </div>
        </Card>

        <Card
          title="Missing Required Prop"
          description="Component used without required props"
        >
          <div className="space-y-3">
            <div className="p-4 bg-gray-50 rounded-lg">
              <p className="text-sm text-gray-700">
                This Card component requires a <code className="px-1 bg-gray-200 rounded">title</code> prop
              </p>
              <Card
                description="Card without required title prop"
              >
                <p className="text-sm text-gray-600">
                  Missing title triggers prop/missing-required
                </p>
              </Card>
            </div>
            <div className="flex gap-2">
              <Badge variant="warning">prop/missing-required</Badge>
              <Badge variant="warning">warning</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="Component Extract Candidate"
          description="Large component that could be extracted"
        >
          <div className="space-y-3">
            <div className="p-4 bg-gray-50 rounded-lg">
              <div className="space-y-2">
                <div className="flex items-center gap-2 p-2 bg-white rounded border">
                  <span className="w-8 h-8 bg-primary-100 rounded flex items-center justify-center text-primary-700 text-sm">1</span>
                  <span className="text-sm text-gray-700">Step 1: Configure settings</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-white rounded border">
                  <span className="w-8 h-8 bg-primary-100 rounded flex items-center justify-center text-primary-700 text-sm">2</span>
                  <span className="text-sm text-gray-700">Step 2: Enter details</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-white rounded border">
                  <span className="w-8 h-8 bg-primary-100 rounded flex items-center justify-center text-primary-700 text-sm">3</span>
                  <span className="text-sm text-gray-700">Step 3: Review & submit</span>
                </div>
                <div className="flex items-center gap-2 p-2 bg-white rounded border">
                  <span className="w-8 h-8 bg-primary-100 rounded flex items-center justify-center text-primary-700 text-sm">4</span>
                  <span className="text-sm text-gray-700">Step 4: Confirmation</span>
                </div>
              </div>
            </div>
            <p className="text-sm text-gray-600">
              Complex component with repeated JSX patterns — suggests extraction
            </p>
            <div className="flex gap-2">
              <Badge variant="primary">component/extract-candidate</Badge>
            </div>
          </div>
        </Card>

        <Card
          title="All Clear"
          description="No errors detected in this component"
        >
          <div className="text-center py-8">
            <div className="w-16 h-16 mx-auto mb-4 bg-success-100 rounded-full flex items-center justify-center">
              <svg className="w-8 h-8 text-success-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-gray-600">No console errors, failed images, or render errors</p>
            <div className="mt-4 flex gap-2 justify-center">
              <Badge variant="success">Clean</Badge>
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}