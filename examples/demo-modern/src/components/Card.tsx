import type { ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  title: string;
  children?: ReactNode;
  tone?: 'neutral' | 'brand';
}

export function Card({ title, children, tone = 'neutral' }: CardProps) {
  return (
    <article className={`${styles.card} ${tone === 'brand' ? styles.brand : ''}`}>
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="text-muted">{children}</div>
    </article>
  );
}
