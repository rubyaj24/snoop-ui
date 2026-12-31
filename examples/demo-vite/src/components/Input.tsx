import React from 'react';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
}

export function Textarea({ label, className = '', ...props }: TextareaProps) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <textarea className={`input resize-none ${className}`} rows={3} {...props} />
    </label>
  );
}
