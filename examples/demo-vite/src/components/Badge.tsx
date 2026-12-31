import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'primary' | 'success';
}

const variants: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-gray-100 text-gray-700',
  primary: 'badge-primary',
  success: 'badge-success',
};

export function Badge({ children, variant = 'default' }: BadgeProps) {
  return <span className={`badge ${variants[variant]}`}>{children}</span>;
}
