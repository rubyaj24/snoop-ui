import type { ReactNode } from 'react';
import styles from './Card.module.css';

export interface CardProps {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  /** Actions rendered in the card footer. */
  actions?: ReactNode;
}

export function Card({ eyebrow, title, children, actions }: CardProps) {
  return (
    <article className={styles.card}>
      {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
      <h2 className={styles.title}>{title}</h2>
      <div className={styles.body}>{children}</div>
      {actions ? <footer className={styles.footer}>{actions}</footer> : null}
    </article>
  );
}
