import './Button.css';

export interface ButtonProps {
  variant: 'primary' | 'secondary' | 'danger';
  children: React.ReactNode;
}

export function Button({ variant, children }: ButtonProps) {
  return <button className={`btn btn-${variant}`}>{children}</button>;
}
