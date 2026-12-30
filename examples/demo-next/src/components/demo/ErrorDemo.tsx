'use client';

import { Component, useEffect, useState, type ReactNode } from 'react';
import { Button } from '../Button';
import { Card } from '../Card';

// INTENTIONAL: this component logs console.error on mount (console/error).
export function ConsoleErrorDemo() {
  useEffect(() => {
    console.error('[snoop demo] intentional console.error from ConsoleErrorDemo');
  }, []);
  return <p>Open the console: this component logged an error when it mounted.</p>;
}

// INTENTIONAL: the image URL does not exist, so naturalWidth is 0 (image/failed).
// A relative path keeps the demo free of outbound network requests.
export function BrokenImageDemo() {
  return <img src="/snoop-demo-missing.png" alt="Intentionally missing image" width={160} />;
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    // Snoop reports render/error for the element marked as the fallback.
    return this.state.failed ? (
      <p data-snoop-error-boundary="true">Caught by the error boundary.</p>
    ) : (
      this.props.children
    );
  }
}

function Thrower() {
  const [boom, setBoom] = useState(false);
  if (boom) throw new Error('[snoop demo] intentional render error');
  return <Button onClick={() => setBoom(true)}>Throw a render error</Button>;
}

// INTENTIONAL: click the button to trigger render/error.
export function RenderErrorDemo() {
  return (
    <Boundary>
      <Thrower />
    </Boundary>
  );
}

export function MissingPropDemo() {
  return (
    // INTENTIONAL: `title` is required on Card (prop/missing-required).
    // @ts-expect-error title is omitted on purpose
    <Card>
      <p>This Card has no title prop.</p>
    </Card>
  );
}
