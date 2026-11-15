import { memo } from 'react';
import './Stat.css';

export interface StatProps {
  label: string;
  value: number;
  hint?: string;
}

export const Stat = memo(function Stat({ label, value, hint }: StatProps) {
  return (
    <div className="stat">
      <dt className="stat-label">{label}</dt>
      <dd className="stat-value">{value}</dd>
      {hint && <dd className="stat-hint">{hint}</dd>}
    </div>
  );
});