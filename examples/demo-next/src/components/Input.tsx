'use client';

import { memo } from 'react';

export interface InputProps {
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
}

export const Input = memo(function Input({
  placeholder,
  value,
  onChange,
}: InputProps) {
  return (
    <input
      className="input"
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
      disabled={false}
    />
  );
});