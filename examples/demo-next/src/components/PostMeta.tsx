import styles from './PostCard.module.css';

export interface PostMetaProps {
  name: string;
  handle: string;
  time: string;
  verified?: boolean;
}

/** Author line of a post: name, handle and time. */
export function PostMeta({ name, handle, time, verified = false }: PostMetaProps) {
  return (
    <div className={styles.meta}>
      <span className={styles.name}>{name}</span>
      {verified && <span className={styles.verified}>✓</span>}
      <span className={styles.handle}>@{handle}</span>
      <span className={styles.time}>· {time}</span>
    </div>
  );
}
