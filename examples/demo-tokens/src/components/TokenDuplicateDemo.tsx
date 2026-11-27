import styles from '../styles.css';

export function TokenDuplicateDemo() {
  return (
    <section className="stat-grid" style={{ marginTop: 'var(--space-8)' }}>
      <Stat label="0.3 Rules" value="11" hint="new in 0.3" />
      <Stat label="Duplicate" value="2" hint="--color-accent, --space-4" />
      <Stat label="Overridden" value="3" hint="#713fff, 16px, 24px" />
    </section>
  );
}