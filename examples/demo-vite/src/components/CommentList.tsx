import { users, type Comment } from '../data';
import { Avatar } from './Avatar';

export interface CommentListProps {
  comments: Comment[];
}

export function CommentList({ comments }: CommentListProps) {
  if (comments.length === 0) {
    return <p className="text-sm text-gray-500">No replies yet.</p>;
  }
  return (
    <ul className="space-y-3">
      {comments.map((comment) => {
        const author = users[comment.author];
        return (
          <li key={comment.id} className="flex gap-2">
            <Avatar name={author?.name ?? comment.author} size="sm" />
            <div className="rounded-xl bg-gray-100 px-3 py-2">
              <p className="text-sm font-semibold text-gray-900">{author?.name}</p>
              <p className="text-sm text-gray-700">{comment.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
