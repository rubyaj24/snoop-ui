import type { Post, User } from '../data';
import { Avatar } from './Avatar';
import { Card } from './Card';
import { LikeButton } from './LikeButton';
import { PostMeta } from './PostMeta';
import { TranslatePost } from './TranslatePost';
import styles from './PostCard.module.css';

export interface PostCardProps {
  post: Post;
  author: User;
  onOpen?: (id: string) => void;
}

export function PostCard({ post, author, onOpen }: PostCardProps) {
  return (
    <Card>
      <div className="flex gap-3">
        <Avatar name={author.name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <PostMeta name={author.name} handle={author.handle} time={post.time} verified={author.pro} />
            {/* INTENTIONAL: an icon-only button with no accessible name (a11y/axe). */}
            <button type="button" className="btn btn-ghost px-2" data-demo="post-more">
              <span aria-hidden="true">⋯</span>
            </button>
          </div>
          <p className={styles.text}>{post.text}</p>
          {post.image && <img className={styles.image} src={post.image} alt="Photo attached to the post" />}
          {post.id === 'p1' && <TranslatePost />}
          <div className={styles.actions}>
            <LikeButton count={post.likes} />
            <button type="button" className="btn btn-ghost" onClick={() => onOpen?.(post.id)}>
              💬 {post.comments.length}
            </button>
            <button type="button" className="btn btn-ghost">↗ Share</button>
          </div>
        </div>
      </div>
    </Card>
  );
}
