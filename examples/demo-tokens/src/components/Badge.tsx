import styles from './Badge.module.css';

export interface BadgeProps {
  label: string;
  tone?: 'accent' | 'neutral';
}

export function Badge({ label, tone = 'accent' }: BadgeProps) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{label}</span>;
}
