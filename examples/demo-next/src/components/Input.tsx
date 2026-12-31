import type { TextareaHTMLAttributes } from 'react';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
}

export function Textarea({ label, className = '', ...props }: TextareaProps) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <textarea className={`input ${className}`.trim()} rows={3} {...props} />
    </label>
  );
}
