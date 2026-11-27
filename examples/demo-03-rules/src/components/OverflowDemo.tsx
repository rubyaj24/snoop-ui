import styles from '../tokens.module.css';

export function OverflowDemo() {
  return (
    <div>
      <p>
        This container has <code>overflow: auto</code> with content larger than
        the container — unintended scrollable overflow:
      </p>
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
      <p className={styles['demo-hardcoded']}>
        Snoop reports <strong>layout/overflow</strong> for elements with
        scrollable overflow that may not be intentional.
      </p>
    </div>
  );
}