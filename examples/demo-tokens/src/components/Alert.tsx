import styles from './Alert.module.css';

export interface AlertProps {
  title: string;
  detail?: string;
}

export function Alert({ title, detail }: AlertProps) {
  return (
    <div className={styles.alert} role="alert">
      <span className={styles.title}>{title}</span>
      {detail ? <span className={styles.detail}>{detail}</span> : null}
    </div>
  );
}
