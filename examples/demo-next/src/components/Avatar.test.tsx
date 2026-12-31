import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Avatar } from './Avatar';

describe('Avatar', () => {
  it('shows initials and an accessible name', () => {
    const html = renderToStaticMarkup(<Avatar name="Maya Chen" />);
    expect(html).toContain('>MC<');
    expect(html).toContain('aria-label="Maya Chen"');
  });
});
