import styles from '../styles.css';

export function ZeroSizeDemo() {
  return (
    <div style={{ display: 'flex', gap: 'var(--space-4)', marginTop: 'var(--space-4)' }}>
      <div style={{ width: 0, height: 20, background: 'var(--color-accent)' }} />
      <div style={{ width: 100, height: 0, background: 'var(--color-danger)' }} />
      <div style={{ width: 0, height: 0, background: 'var(--color-muted)' }} />
    </div>
  );
}