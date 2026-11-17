import { memo, type ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  title: string;
  children: ReactNode;
}

export const Card = memo(function Card({ title, children }: CardProps) {
  return (
    <div className={styles.card}>
      <h2 className={styles.title}>{title}</h2>
      {children}
    </div>
  );
});
