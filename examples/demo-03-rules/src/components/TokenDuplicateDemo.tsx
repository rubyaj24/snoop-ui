import styles from '../tokens.module.css';

export function TokenDuplicateDemo() {
  return (
    <div className={styles['demo-hardcoded']}>
      <p>
        Tokens <code>--color-accent</code> and <code>--space-4</code> are each
        defined twice in <code>tokens.css</code> (two <code>:root</code> blocks).
        Snoop will report <strong>token/duplicate</strong> for each.
      </p>
    </div>
  );
}