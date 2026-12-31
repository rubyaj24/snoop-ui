import { useState } from 'react';
import { Button } from './Button';

export interface ComposerProps {
  onPost: (body: string) => void;
}

export function Composer({ onPost }: ComposerProps) {
  const [body, setBody] = useState('');
  return (
    <form
      className="flex gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onPost(body);
        setBody('');
      }}
    >
      <input
        aria-label="Write a post"
        className="flex-1 bg-surface text-ink"
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <Button disabled={body.trim() === ''}>Post</Button>
    </form>
  );
}
