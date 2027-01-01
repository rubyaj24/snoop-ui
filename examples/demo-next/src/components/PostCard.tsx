import Link from 'next/link';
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
  /** Show a placeholder while the post loads. */
  loading?: boolean;
  /** Pause interactions. */
  disabled?: boolean;
  /** Show this message instead of the post. */
  error?: string | null;
  /** Show the empty feed message instead of the post. */
  empty?: boolean;
}

export function PostCard({
  post,
  author,
  loading = false,
  disabled = false,
  error = null,
  empty = false,
}: PostCardProps) {
  if (empty) {
    return (
      <Card>
        <p>No posts yet. Be the first to share.</p>
      </Card>
    );
  }
  if (error) {
    return (
      <Card>
        <p role="alert">Could not load post: {error}</p>
      </Card>
    );
  }
  if (loading) {
    return (
      <Card>
        <p aria-busy="true">Loading post…</p>
      </Card>
    );
  }
  return (
    <Card>
      <div className="row">
        <Link href={`/u/${author.handle}`}>
          <Avatar name={author.name} />
        </Link>
        <div className="grow min-w-0">
          <div className="row row-between">
            <PostMeta
              name={author.name}
              handle={author.handle}
              time={post.time}
              verified={author.pro}
            />
            {/* INTENTIONAL: an icon-only button with no accessible name (a11y/axe). */}
            <button type="button" className="btn btn-ghost" data-demo="post-more">
              <span aria-hidden="true">⋯</span>
            </button>
          </div>
          <p className={styles.text}>{post.text}</p>
          {post.image && (
            <img className={styles.image} src={post.image} alt="Photo attached to the post" />
          )}
          {post.id === 'p1' && <TranslatePost />}
          <div className={styles.actions}>
            <LikeButton count={post.likes} />
            <Link href={`/post/${post.id}`} className="btn btn-ghost">
              💬 {post.comments.length}
            </Link>
            <button type="button" className="btn btn-ghost" disabled={disabled}>
              ↗ Share
            </button>
          </div>
        </div>
      </div>
    </Card>
  );
}
