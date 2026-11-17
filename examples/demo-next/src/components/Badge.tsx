import { memo } from 'react';
import './Badge.css';

export interface BadgeProps {
  label: string;
}

export const Badge = memo(function Badge({ label }: BadgeProps) {
  return <span className="badge">{label}</span>;
});
