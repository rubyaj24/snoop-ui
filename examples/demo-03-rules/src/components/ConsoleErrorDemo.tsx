import { useEffect } from 'react';
import styles from '../tokens.module.css';

function ConsoleErrorComponent() {
  useEffect(() => {
    console.error('Intentional console.error for demo');
  }, []);

  return (
    <div className={styles['demo-hardcoded']}>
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
      <p className={styles['demo-hardcoded']}>
        Snoop will report <strong>console/error</strong> for this element (agent
        must report console errors).
      </p>
    </div>
  );
}