import styles from '../tokens.module.css';

export function ZeroSizeDemo() {
  return (
    <div>
      <p>
        These elements have zero width or height:
      </p>
      <div
        style={{
          width: 0,
          height: 20,
          background: 'var(--color-accent)',
          marginBottom: '8px',
        }}
      />
      <div
        style={{
          width: 100,
          height: 0,
          background: 'var(--color-danger)',
          marginBottom: '8px',
        }}
      />
      <div
        style={{
          width: 0,
          height: 0,
          background: 'var(--color-muted)',
        }}
      />
      <p className={styles['demo-hardcoded']}>
        Snoop reports <strong>layout/zero-size</strong> for each element with
        <code>width === 0</code> or <code>height === 0</code>.
      </p>
    </div>
  );
}