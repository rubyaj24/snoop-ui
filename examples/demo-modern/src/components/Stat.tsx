export interface StatProps {
  label: string;
  value: number;
  hint?: string;
}

export function Stat({ label, value, hint }: StatProps) {
  return (
    <dl className="bg-surface">
      <dt className="text-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
      {hint ? <dd className="text-muted">{hint}</dd> : null}
    </dl>
  );
}
