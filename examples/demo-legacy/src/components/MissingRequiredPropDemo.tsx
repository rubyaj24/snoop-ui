interface RequiredPropComponentProps {
  /** Required prop — missing in demo usage */
  userId: string;
  name?: string;
}

export function RequiredPropComponent({
  userId,
  name = 'User',
}: RequiredPropComponentProps) {
  return (
    <div className="p-4 bg-amber-50 border border-amber-200 rounded-md">
      <p>RequiredPropComponent rendered with:</p>
      <ul className="list-disc list-inside mt-2 space-y-1">
        <li><code>userId</code>: {userId || '<em>missing!</em>'}</li>
        <li><code>name</code>: {name}</li>
      </ul>
    </div>
  );
}

export function MissingRequiredPropDemo() {
  return (
    <div>
      <p className="text-sm text-muted-foreground mb-2">
        <code>RequiredPropComponent</code> requires <code>userId</code> but receives none:
      </p>
      <RequiredPropComponent name="Demo User" />
      <p className="mt-2 text-sm text-muted-foreground">
        Snoop will report <strong>prop/missing-required</strong> for the missing
        <code>userId</code> prop.
      </p>
    </div>
  );
}