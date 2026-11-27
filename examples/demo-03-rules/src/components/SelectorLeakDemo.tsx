import styles from '../tokens.module.css';

export function SelectorLeakDemo() {
  return (
    <div className={styles['demo-hardcoded']}>
      <p>
        The global stylesheet (<code>styles.css</code>) contains these leaky
        selectors:
      </p>
      <ul>
        <li><code>button</code> — global element selector</li>
        <li><code>.card</code> — global class selector</li>
        <li><code>img</code> — global tag selector</li>
      </ul>
      <p>
        These may unintentionally style components. Snoop reports
        <strong>selector/leak</strong>. Fix: use CSS Modules or scoped classes.
      </p>
      <button>Global button selector applies here</button>
      <div className="card">Global .card class applies here</div>
      <img src="https://via.placeholder.com/100" alt="Global img selector" />
    </div>
  );
}