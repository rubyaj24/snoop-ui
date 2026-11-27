import styles from '../tokens.module.css';

export function ContrastDemo() {
  const lessThan = '<';
  return (
    <div>
      <p>
        Low contrast text examples (below WCAG AA 4.5:1):
      </p>
      <div
        style={{
          color: '#999999',
          background: '#ffffff',
          padding: '16px',
          border: '1px solid var(--color-border)',
          marginBottom: '12px',
        }}
      >
        <strong>Gray on white</strong> — #999 on #fff ≈ 2.8:1 (fails AA)
      </div>
      <div
        style={{
          color: '#777777',
          background: '#f0f0f0',
          padding: '16px',
          border: '1px solid var(--color-border)',
        }}
      >
        <strong>Medium gray on light gray</strong> — #777 on #f0f0f0 ≈ 3.5:1 (fails AA)
      </div>
      <p className={styles['demo-hardcoded']}>
        Snoop computes contrast ratio from computed styles and reports
        <strong>a11y/contrast</strong> when ratio {lessThan} 4.5:1.
      </p>
    </div>
  );
}