import { memo, type ReactNode } from 'react';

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
      className={variant === 'primary' ? 'bg-accent text-white' : 'bg-surface text-ink'}
      disabled={disabled}
      onClick={onClick}
      style={{ padding: '0.5rem 1rem' }}
    >
      {children}
    </button>
  );
});
