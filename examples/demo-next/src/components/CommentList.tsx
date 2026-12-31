import { users, type Comment } from '../data';
import { Avatar } from './Avatar';

export interface CommentListProps {
  comments: Comment[];
}

export function CommentList({ comments }: CommentListProps) {
  if (comments.length === 0) {
    return <p className="muted">No replies yet.</p>;
  }
  return (
    <ul className="stack-sm">
      {comments.map((comment) => {
        const author = users[comment.author];
        return (
          <li key={comment.id} className="row">
            <Avatar name={author?.name ?? comment.author} size="sm" />
            <div className="bubble">
              <p className="bubble-name">{author?.name}</p>
              <p className="bubble-text">{comment.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
