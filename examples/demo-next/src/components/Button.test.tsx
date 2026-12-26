import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('uses the primary class by default', () => {
    expect(renderToStaticMarkup(<Button>Go</Button>)).toContain('class="btn-primary"');
  });

  it('uses the ghost class and honors disabled', () => {
    const html = renderToStaticMarkup(
      <Button variant="ghost" disabled>
        Go
      </Button>,
    );
    expect(html).toContain('btn-ghost');
    expect(html).toContain('disabled');
  });
});
