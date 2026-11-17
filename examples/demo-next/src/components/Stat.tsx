'use client';

import { memo } from 'react';

export interface StatProps {
  label: string;
  value: string | number;
  hint?: string;
}

export const Stat = memo(function Stat({
  label,
  value,
  hint,
}: StatProps) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  );
});