import styles from '../tokens.module.css';

interface RequiredPropComponentProps {
  /** Required prop — missing in demo usage */
  userId: string;
  name?: string;
}

/**
 * Component with a required prop. Used without it to trigger
 * prop/missing-required.
 */
export function RequiredPropComponent({
  userId,
  name = 'User',
}: RequiredPropComponentProps) {
  return (
    <div className={styles['demo-hardcoded']}>
      <p>RequiredPropComponent rendered with:</p>
      <ul>
        <li><code>userId</code>: {userId || '<em>missing!</em>'}</li>
        <li><code>name</code>: {name}</li>
      </ul>
    </div>
  );
}

export function MissingRequiredPropDemo() {
  // Intentionally omitting required `userId` prop
  return (
    <div>
      <p>
        <code>RequiredPropComponent</code> requires <code>userId</code> but
        receives none:
      </p>
      <RequiredPropComponent name="Demo User" />
      <p className={styles['demo-hardcoded']}>
        Snoop will report <strong>prop/missing-required</strong> for the missing
        <code>userId</code> prop.
      </p>
    </div>
  );
}