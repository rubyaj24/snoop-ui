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
    <div style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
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
      <p style={{ padding: 'var(--space-4)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)' }}>
        Snoop will report <strong>prop/missing-required</strong> for the missing
        <code>userId</code> prop.
      </p>
    </div>
  );
}