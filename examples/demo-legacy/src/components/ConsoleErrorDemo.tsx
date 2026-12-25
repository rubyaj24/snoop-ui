import { useEffect } from 'react';

function ConsoleErrorComponent() {
  useEffect(() => {
    console.error('Intentional console.error for demo');
  }, []);

  return (
    <div className="p-4 bg-amber-50 border border-amber-200 rounded-md">
      <p>This component calls <code>console.error</code> in a useEffect.</p>
      <p className="text-sm text-muted-foreground mt-1">
        Check the browser console — you should see the error.
      </p>
    </div>
  );
}

export function ConsoleErrorDemo() {
  return (
    <div>
      <p className="text-sm text-muted-foreground mb-2">
        <code>ConsoleErrorComponent</code> logs an error to the console:
      </p>
      <ConsoleErrorComponent />
      <p className="mt-2 text-sm text-muted-foreground">
        Snoop will report <strong>console/error</strong> for this element (agent
        intercepts console.error and attaches to nearest snoop-tagged element).
      </p>
    </div>
  );
}