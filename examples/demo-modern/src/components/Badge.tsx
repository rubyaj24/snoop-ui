import { forwardRef } from 'react';

export interface BadgeProps {
  label: string;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge({ label }, ref) {
  return (
    <span ref={ref} className="bg-surface px-2 py-1 text-sm text-muted">
      {label}
    </span>
  );
});
