'use client';

import { useState } from 'react';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Textarea } from './Input';

export interface ComposerProps {
  name: string;
}

export function Composer({ name }: ComposerProps) {
  const [text, setText] = useState('');
  const [posted, setPosted] = useState(false);
  return (
    <section className="panel">
      <div className="row">
        <Avatar name={name} />
        <div className="grow">
          <Textarea
            label="What is happening?"
            placeholder="What is happening?"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setPosted(false);
            }}
          />
          <div className="row row-end">
            {posted && <span className="muted">Posted (the demo does not save posts).</span>}
            <Button
              disabled={text.trim() === ''}
              onClick={() => {
                setText('');
                setPosted(true);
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
