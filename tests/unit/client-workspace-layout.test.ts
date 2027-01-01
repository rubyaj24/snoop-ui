import { describe, expect, it } from 'vitest';
import { scanSummary } from '../../src/client/status.js';
import {
  INSPECTOR_SECTIONS,
  canvasAvailable,
  headerSummary,
  sectionForTab,
  selectDrawerTab,
} from '../../src/client/workspace-layout.js';

describe('workspace layout helpers', () => {
  it('places every inspector tab in exactly one section', () => {
    const all = [
      'props',
      'states',
      'scenarios',
      'providers',
      'styles',
      'cascade',
      'impact',
      'tokens',
      'code',
      'usages',
      'issues',
    ];
    const placed = INSPECTOR_SECTIONS.flatMap((section) => section.tabs);
    expect([...placed].sort()).toEqual([...all].sort());
  });

  it('finds the section for a tab', () => {
    expect(sectionForTab('props')).toBe('properties');
    expect(sectionForTab('cascade')).toBe('appearance');
    expect(sectionForTab('issues')).toBe('quality');
  });

  it('lets an explicit drawer choice win', () => {
    expect(
      selectDrawerTab({ requested: 'diagnostics', testsLoading: true, hasTestResult: true }),
    ).toBe('diagnostics');
  });

  it('shows tests while they run or after a result, else diagnostics', () => {
    expect(selectDrawerTab({ testsLoading: true, hasTestResult: false })).toBe('tests');
    expect(selectDrawerTab({ testsLoading: false, hasTestResult: true })).toBe('tests');
    expect(selectDrawerTab({ testsLoading: false, hasTestResult: false })).toBe('diagnostics');
  });

  it('summarises header counts', () => {
    expect(headerSummary(null, 0)).toBe('Waiting for the first scan');
    expect(headerSummary(12, 1)).toBe('12 components · 1 issue');
    expect(headerSummary(12, 3, 22)).toBe('12 components · 3 issues · 22 known');
    expect(headerSummary(12, 3, 0)).toBe('12 components · 3 issues');
    expect(headerSummary(12, 0)).toBe('12 components · 0 issues');
  });
});

describe('scan summary', () => {
  it('folds scan status and cached files into one label', () => {
    expect(scanSummary('ready', { files: 40, cachedFiles: 38 })).toBe(
      'Up to date · 40 files · 38 cached',
    );
    expect(scanSummary('scanning', undefined)).toBe('Scanning');
  });
});

describe('canvasAvailable', () => {
  it('allows the Vite canvas and an app-served canvas, and nothing else', () => {
    expect(canvasAvailable({ canvas: true })).toBe(true);
    expect(
      canvasAvailable({ canvas: false, canvasUrl: 'http://localhost:3000/snoop-canvas' }),
    ).toBe(true);
    expect(canvasAvailable({ canvas: false })).toBe(false);
    expect(canvasAvailable(null)).toBe(true);
  });
});
