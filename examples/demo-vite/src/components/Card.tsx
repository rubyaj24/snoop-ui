import React from 'react';
import styles from './Card.module.css';

interface CardProps {
  children: React.ReactNode;
  title?: string;
  className?: string;
}

export function Card({ children, title, className = '' }: CardProps) {
  return (
    <article className={`${styles.card} ${className}`}>
      {title && <h2 className={styles.title}>{title}</h2>}
      <div className={styles.content}>{children}</div>
    </article>
  );
}

export interface StatProps {
  label: string;
  value: string | number;
}

export function Stat({ label, value }: StatProps) {
  return (
    <div className="flex flex-col">
      <span className="text-lg font-bold text-gray-900 tabular-nums">{value}</span>
      <span className="text-xs text-gray-500">{label}</span>
    </div>
  );
}
