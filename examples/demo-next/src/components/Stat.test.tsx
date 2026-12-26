import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Stat } from './Stat';

describe('Stat', () => {
  it('renders label and value', () => {
    const html = renderToStaticMarkup(<Stat label="Users" value={7} />);
    expect(html).toContain('Users');
    expect(html).toContain('>7<');
    expect(html).not.toContain('stat-hint');
  });

  it('renders the hint only when given', () => {
    const html = renderToStaticMarkup(<Stat label="Users" value={7} hint="Online" />);
    expect(html).toContain('stat-hint');
  });
});
