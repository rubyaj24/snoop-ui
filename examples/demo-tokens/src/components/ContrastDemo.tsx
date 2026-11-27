import styles from '../styles.css';

export function ContrastDemo() {
  const lessThan = '<';
  return (
    <div style={{ marginTop: 'var(--space-4)' }}>
      <div
        style={{
          color: '#999999',
          background: '#ffffff',
          padding: 'var(--space-4)',
          border: '1px solid var(--color-border)',
          marginBottom: 'var(--space-3)',
        }}
      >
        <strong>Gray on white</strong> — #999 on #fff ≈ 2.8:1 (fails AA)
      </div>
      <div
        style={{
          color: '#777777',
          background: '#f0f0f0',
          padding: 'var(--space-4)',
          border: '1px solid var(--color-border)',
        }}
      >
        <strong>Medium gray on light gray</strong> — #777 on #f0f0f0 ≈ 3.5:1 (fails AA)
      </div>
      <p style={{ fontSize: '0.75rem', color: 'var(--color-muted)' }}>
        Snoop computes contrast ratio from computed styles and reports
        <strong>a11y/contrast</strong> when ratio {lessThan} 4.5:1.
      </p>
    </div>
  );
}