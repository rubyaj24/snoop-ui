import { useEffect } from 'react';

function ConsoleErrorComponent() {
  useEffect(() => {
    console.error('Intentional console.error for demo');
  }, []);

  return (
    <div style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
      <p>This component calls <code>console.error</code> in a useEffect.</p>
      <p>Check the browser console — you should see the error.</p>
    </div>
  );
}

export function ConsoleErrorDemo() {
  return (
    <div>
      <p>
        <code>ConsoleErrorComponent</code> logs an error to the console:
      </p>
      <ConsoleErrorComponent />
      <p style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
        Snoop will report <strong>console/error</strong> for this element (agent
        intercepts console.error and attaches to nearest snoop-tagged element).
      </p>
    </div>
  );
}