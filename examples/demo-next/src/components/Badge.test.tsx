import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Badge } from './Badge';

describe('Badge', () => {
  it('renders its label in a badge span', () => {
    expect(renderToStaticMarkup(<Badge label="New" />)).toBe('<span class="badge">New</span>');
  });

  it('escapes markup in the label', () => {
    expect(renderToStaticMarkup(<Badge label="<b>" />)).toContain('&lt;b&gt;');
  });
});
