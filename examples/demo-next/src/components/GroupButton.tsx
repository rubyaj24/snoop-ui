'use client';

import { memo, type ReactNode } from 'react';

export interface GroupButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'ghost';
  spaced?: boolean;
}

export const GroupButton = memo(function GroupButton({
  children,
  variant = 'primary',
  spaced = false,
}: GroupButtonProps) {
  const classes = [
    'group-button',
    variant === 'primary' && 'group-button--primary',
    variant === 'ghost' && 'group-button--ghost',
    spaced && 'group-button--spaced',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button className={classes}>{children}</button>
  );
});