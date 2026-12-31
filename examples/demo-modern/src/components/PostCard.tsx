import { useState } from 'react';
import { Avatar } from './Avatar';
import { Button } from './Button';
import styles from './PostCard.module.css';

export interface PostCardProps {
  author: string;
  body: string;
  likes?: number;
}

export function PostCard({ author, body, likes = 0 }: PostCardProps) {
  const [liked, setLiked] = useState(false);
  return (
    <article className={`${styles.card} ${liked ? styles.liked : ''}`}>
      <header className="flex items-center gap-3">
        <Avatar name={author} />
        <h2 className="text-lg font-semibold text-ink">{author}</h2>
      </header>
      <p className="text-muted">{body}</p>
      <Button variant="ghost" onClick={() => setLiked((value) => !value)}>
        {liked ? 'Unlike' : 'Like'} ({likes + (liked ? 1 : 0)})
      </Button>
    </article>
  );
}
