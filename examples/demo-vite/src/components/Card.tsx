import React from 'react';
import styles from './Card.module.css';

interface CardProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Card({ title, description, children, footer, className = '' }: CardProps) {
  return (
    <article className={`${styles.card} ${className}`} data-snoop-component="Card">
      <header className={styles.header}>
        <h3 className={styles.title}>{title}</h3>
        {description && <p className={styles.description}>{description}</p>}
      </header>
      <div className={styles.content}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </article>
  );
}

export interface StatProps {
  label: string;
  value: string | number;
  trend?: { value: number; label: string };
  trendPositive?: boolean;
}

export function Stat({ label, value, trend, trendPositive = true }: StatProps) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-3xl font-bold text-gray-900 tabular-nums">{value}</span>
      <div className="flex flex-col">
        <span className="text-sm text-gray-500">{label}</span>
        {trend && (
          <span className={`text-xs font-medium ${trendPositive ? 'text-success-600' : 'text-error-600'}`}>
            {trendPositive ? '↑' : '↓'} {trend.value}% {trend.label}
          </span>
        )}
      </div>
    </div>
  );
}