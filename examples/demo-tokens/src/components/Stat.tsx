export interface StatProps {
  label: string;
  value: number;
  hint?: string;
}

export function Stat({ label, value, hint }: StatProps) {
  return (
    <dl className="stat">
      <dt className="stat-label">{label}</dt>
      <dd style={{ margin: 0, color: 'var(--color-accent)', fontSize: '1.5rem' }}>{value}</dd>
      {hint ? <dd className="stat-label">{hint}</dd> : null}
    </dl>
  );
}
