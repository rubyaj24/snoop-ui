'use client';

import { memo, type ReactNode } from 'react';
import './Button.css';

export interface ButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  onClick?: () => void;
}

export const Button = memo(function Button({
  children,
  variant = 'primary',
  disabled = false,
  onClick,
}: ButtonProps) {
  return (
    <button
      className={variant === 'primary' ? 'btn-primary' : 'btn-ghost'}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
});
