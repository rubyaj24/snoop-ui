import { useState } from 'react';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Textarea } from './Input';

export interface ComposerProps {
  name: string;
  onPost?: (text: string) => void;
}

export function Composer({ name, onPost }: ComposerProps) {
  const [text, setText] = useState('');
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 transition-shadow focus-within:border-primary-500 focus-within:shadow-elevated">
      <div className="flex gap-3">
        <Avatar name={name} />
        <div className="flex-1">
          <Textarea
            label="What is happening?"
            placeholder="What is happening?"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="mt-2 flex justify-end">
            <Button
              disabled={text.trim() === ''}
              onClick={() => {
                onPost?.(text.trim());
                setText('');
              }}
            >
              Post
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
