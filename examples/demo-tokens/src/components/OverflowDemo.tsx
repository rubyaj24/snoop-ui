import styles from '../styles.css';

export function OverflowDemo() {
  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <div
        style={{
          width: '200px',
          height: '100px',
          overflow: 'auto',
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
        }}
      >
        <div style={{ width: '400px', height: '200px', background: 'linear-gradient(45deg, var(--color-accent), var(--color-danger))' }}>
          Wide/tall content forces scrollbars
        </div>
      </div>
    </div>
  );
}