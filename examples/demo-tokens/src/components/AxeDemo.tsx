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
      <p style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
        Enable <code>a11y/axe: 'warning'</code> in <code>snoop.config.ts</code> to
        run axe-core checks. Snoop will report <strong>a11y/axe</strong> for each
        violation found.
      </p>
    </div>
  );
}