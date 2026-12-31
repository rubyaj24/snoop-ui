'use client';

import { useState } from 'react';
import styles from './PostCard.module.css';

export interface LikeButtonProps {
  count: number;
}

export function LikeButton({ count }: LikeButtonProps) {
  const [liked, setLiked] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={liked}
      className={`btn btn-ghost ${liked ? styles.liked : ''}`}
      onClick={() => setLiked(!liked)}
    >
      {liked ? '♥' : '♡'} {count + (liked ? 1 : 0)}
    </button>
  );
}
