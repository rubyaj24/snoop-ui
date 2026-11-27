import styles from '../tokens.module.css';

export function TokenOverriddenDemo() {
  return (
    <div className={styles['demo-hardcoded']}>
      <p>
        This element has hardcoded values matching tokens:
      </p>
      <ul>
        <li><code>color: #713fff</code> matches <code>--color-accent</code></li>
        <li><code>padding: 16px</code> matches <code>--space-4</code></li>
        <li><code>margin: 24px</code> matches <code>--space-6</code></li>
      </ul>
      <p>
        Snoop will report <strong>token/overridden</strong> for each. Fix: use
        <code>var(--color-accent)</code>, <code>var(--space-4)</code>,
        <code>var(--space-6)</code>.
      </p>
    </div>
  );
}