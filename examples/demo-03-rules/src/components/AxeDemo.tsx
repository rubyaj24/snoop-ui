import styles from '../tokens.module.css';

export function AxeDemo() {
  return (
    <div>
      <p>
        Accessibility violations detectable by axe-core:
      </p>
      <ul>
        <li>
          <label>
            <input type="checkbox" /> Missing label for checkbox input
          </label>
        </li>
        <li>
          <button style={{ background: 'transparent', border: 'none', color: '#999' }}>
            Low contrast button text
          </button>
        </li>
        <li>
          <img src="icon.png" alt="" /> Missing alt text on image
        </li>
        <li>
          <div role="button" tabIndex={0}>
            Div used as button without proper role/keyboard handling
          </div>
        </li>
      </ul>
      <p className={styles['demo-hardcoded']}>
        Enable <code>a11y/axe: 'warning'</code> in <code>snoop.config.ts</code> to
        run axe-core checks. Snoop will report <strong>a11y/axe</strong> for each
        violation found.
      </p>
    </div>
  );
}