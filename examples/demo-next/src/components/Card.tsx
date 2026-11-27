import { memo, type ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  title: string;
  children: ReactNode;
  className?: string;
}

export const Card = memo(function Card({ title, children, className }: CardProps) {
  return (
    <div className={`${styles.card} ${className ?? ''}`}>
      <h2 className={styles.title}>{title}</h2>
      {children}
    </div>
  );
});
