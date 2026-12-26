import { describe, expect, it } from 'vitest';
import { isOverflowTab, moreLabel, tabLabel } from '../../src/client/inspector-tabs.js';

describe('inspector tabs', () => {
  it('detects overflow sections', () => {
    expect(isOverflowTab('cascade')).toBe(true);
    expect(isOverflowTab('states')).toBe(true);
    expect(isOverflowTab('impact')).toBe(true);
    expect(isOverflowTab('props')).toBe(false);
    expect(isOverflowTab('issues')).toBe(false);
  });

  it('shows the active overflow section on the More button', () => {
    expect(moreLabel('props')).toBe('More');
    expect(moreLabel('issues')).toBe('More');
    expect(moreLabel('cascade')).toBe('Cascade');
  });

  it('keeps the issue count in the Issues label', () => {
    expect(tabLabel('issues', 3)).toBe('Issues · 3');
    expect(tabLabel('styles', 3)).toBe('Styles');
  });
});
