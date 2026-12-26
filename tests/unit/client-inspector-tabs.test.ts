import { describe, expect, it } from 'vitest';
import { selectionState, tabLabel } from '../../src/client/inspector-tabs.js';
import {
  INSPECTOR_SECTIONS,
  sectionForTab,
  sectionLabel,
} from '../../src/client/workspace-layout.js';

describe('inspector sections', () => {
  it('lists the four sections in order', () => {
    expect(INSPECTOR_SECTIONS.map((section) => section.id)).toEqual([
      'properties',
      'appearance',
      'code',
      'quality',
    ]);
  });

  it('keeps every earlier view reachable', () => {
    const placed = INSPECTOR_SECTIONS.flatMap((section) => section.tabs);
    for (const tab of ['props', 'states', 'styles', 'cascade', 'impact', 'issues'] as const) {
      expect(placed).toContain(tab);
    }
  });

  it('puts design tokens in Appearance', () => {
    expect(sectionForTab('tokens')).toBe('appearance');
    expect(sectionForTab('code')).toBe('code');
  });

  it('keeps the issue count in the Quality label only', () => {
    expect(sectionLabel('quality', 3)).toBe('Quality · 3');
    expect(sectionLabel('appearance', 3)).toBe('Appearance');
  });

  it('labels sub-views', () => {
    expect(tabLabel('code')).toBe('Source');
    expect(tabLabel('cascade')).toBe('Cascade');
    expect(tabLabel('usages')).toBe('Usages');
    expect(sectionForTab('usages')).toBe('code');
  });

  it('classifies the selection for empty states', () => {
    expect(selectionState(false, false)).toBe('none');
    expect(selectionState(true, false)).toBe('not-rendered');
    expect(selectionState(true, true)).toBe('rendered');
  });
});
