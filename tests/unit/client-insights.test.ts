import { describe, expect, it } from 'vitest';
import {
  buildStyleCards,
  diagnosticTitle,
  formatLocation,
  skeletonRows,
  sourceLabel,
  tokenCategory,
  tokenStats,
  sameElements,
} from '../../src/client/insights.js';
import { computeDiagnosticCounts, diagnosticBelongsTo } from '../../src/client/tree.js';
import type { ElementDetail, MeasuredElement } from '@snoopui/core/runtime/protocol.js';
import type { Diagnostic } from '@snoopui/core/schema/diagnostics.js';
import type { ComponentNode } from '@snoopui/core/schema/manifest.js';
import type { StyleIndex } from '@snoopui/core/schema/styles.js';
import type { StyleProvenance } from '@snoopui/core/styles/provenance.js';

const rect = {
  x: 0,
  y: 0,
  width: 40,
  height: 20,
  top: 0,
  left: 0,
  right: 40,
  bottom: 20,
};

const detail: ElementDetail = {
  src: 'src/App.tsx:12:4',
  tag: 'button',
  rect,
  style: {
    'padding-top': '16px',
    'padding-right': '16px',
    'padding-bottom': '16px',
    'padding-left': '16px',
    color: 'rgb(47, 111, 235)',
  },
  classes: ['button'],
  inlineStyle: {},
  matchedRules: [
    {
      selector: '.button',
      order: 0,
      atRules: [],
      declarations: [
        { property: 'padding', value: '1rem', important: false },
        { property: 'color', value: 'var(--color-accent)', important: false },
      ],
    },
  ],
};

const styles: StyleIndex = {
  version: 1,
  tokens: { '--color-accent': '#2f6feb', '--spacing-4': '16px' },
  rules: [
    {
      id: 'src/Button.module.css:7:1',
      file: 'src/Button.module.css',
      selector: '.button',
      line: 7,
      col: 1,
      declarations: [
        { property: 'padding', value: '1rem', important: false, line: 7, col: 3 },
        {
          property: 'color',
          value: 'var(--color-accent)',
          important: false,
          line: 8,
          col: 3,
        },
      ],
      atRules: [],
      module: true,
    },
  ],
  inlineStyles: [],
  tailwind: false,
  errors: [],
};

function diagnostic(code: string, file = 'src/Button.module.css'): Diagnostic {
  return {
    code,
    severity: 'warning',
    confidence: 'EXTRACTED',
    file,
    range: { start: { line: 7, col: 3 }, end: { line: 7, col: 12 } },
    message: `${code} issue`,
    fingerprint: `${code}:src/Button.module.css:7`,
  };
}

describe('buildStyleCards', () => {
  it('groups longhands into one source declaration and attaches issues', () => {
    const provenance: StyleProvenance = {
      'padding-top': {
        kind: 'css-module',
        confidence: 'EXTRACTED',
        file: 'src/Button.module.css',
        line: 7,
        col: 3,
        selector: '.button',
      },
      'padding-right': {
        kind: 'css-module',
        confidence: 'EXTRACTED',
        file: 'src/Button.module.css',
        line: 7,
        col: 3,
        selector: '.button',
      },
      color: {
        kind: 'css-module',
        confidence: 'EXTRACTED',
        file: 'src/Button.module.css',
        line: 8,
        col: 3,
        selector: '.button',
      },
    };

    const colorIssue = {
      ...diagnostic('token/hardcoded-match'),
      range: { start: { line: 8, col: 3 }, end: { line: 8, col: 12 } },
    };
    const cards = buildStyleCards(detail, provenance, styles, [colorIssue]);

    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      title: 'color',
      value: 'var(--color-accent)',
      computed: 'rgb(47, 111, 235)',
      token: '--color-accent',
      selector: '.button',
    });
    expect(cards[1]).toMatchObject({
      title: 'padding',
      value: '1rem',
      properties: ['padding-top', 'padding-right'],
      computed: '16px',
      issue: undefined,
    });
  });

  it('ignores unknown provenance and falls back to computed values', () => {
    const cards = buildStyleCards(
      detail,
      { color: { kind: 'unknown', confidence: 'INFERRED' } },
      null,
      [],
    );

    expect(cards).toEqual([]);
  });
});

describe('tokenStats', () => {
  it('counts var() references and hardcoded fix suggestions', () => {
    const stats = tokenStats(styles.tokens, styles, [
      {
        ...diagnostic('token/hardcoded-match'),
        fix: { kind: 'replace', text: 'var(--color-accent)' },
      },
      { ...diagnostic('token/near-match'), fix: { kind: 'replace', text: 'var(--spacing-4)' } },
    ]);

    expect(stats.map((item) => [item.name, item.references, item.hardcoded])).toEqual([
      ['--color-accent', 1, 1],
      ['--spacing-4', 0, 1],
    ]);
    expect(tokenCategory(stats[0]!)).toBe('colors');
    expect(tokenCategory({ name: '--text-body', value: '16px' })).toBe('typography');
    expect(tokenCategory({ name: '--radius-card', value: '4px' })).toBeUndefined();
  });
});

describe('inspector helpers', () => {
  const elements: MeasuredElement[] = [
    { src: 'src/App.tsx:12:4', tag: 'button', rect },
    { src: 'src/App.tsx:20:4', tag: 'div', rect },
  ];

  it('returns skeleton rows in selection order for measured sources', () => {
    expect(skeletonRows(['src/App.tsx:20:4', 'missing', 'src/App.tsx:12:4'], elements)).toEqual([
      { src: 'src/App.tsx:20:4', tag: 'div', line: 20 },
      { src: 'src/App.tsx:12:4', tag: 'button', line: 12 },
    ]);
  });

  it('formats diagnostic titles, sources, and locations', () => {
    expect(diagnosticTitle(diagnostic('token/near-match'))).toBe('Value is close to a token');
    expect(diagnosticTitle(diagnostic('custom'))).toBe('custom');
    expect(sourceLabel({ kind: 'css-module', confidence: 'EXTRACTED' })).toBe('CSS module');
    expect(sourceLabel({ kind: 'unknown', confidence: 'INFERRED' })).toBe('Unknown source');
    expect(formatLocation({ file: 'src/Button.module.css', line: 7 })).toBe('Button.module.css:7');
    expect(formatLocation({})).toBe('unknown source');
  });

  it('counts diagnostics by severity for a component and adjacent stylesheet', () => {
    const node = { file: 'src/Button.tsx' } as ComponentNode;
    const counts = computeDiagnosticCounts([node], {
      version: 1,
      diagnostics: [
        diagnostic('token/hardcoded-match'),
        { ...diagnostic('token/undefined-var'), severity: 'error' },
        { ...diagnostic('custom', 'src/Other.css'), severity: 'info' },
      ],
    });

    expect(counts.get(node.id)).toEqual({ total: 2, errors: 1, warnings: 1, infos: 0 });
    expect(diagnosticBelongsTo(node, { file: 'src/Button.module.css' })).toBe(true);
    expect(diagnosticBelongsTo(node, { file: 'src/Other.css' })).toBe(false);
    expect(computeDiagnosticCounts([node], null).get(node.id)).toEqual({
      total: 0,
      errors: 0,
      warnings: 0,
      infos: 0,
    });
  });
});

describe('sameElements', () => {
  const rect = { x: 1, y: 2, width: 3, height: 4, top: 2, left: 1, right: 4, bottom: 6 };
  const el = (src: string, extra: object = {}) => ({ src, tag: 'div', rect, ...extra });

  it('treats repeated frames as equal', () => {
    expect(sameElements([el('a:1:1')], [el('a:1:1')])).toBe(true);
    expect(sameElements([], [])).toBe(true);
  });

  it('detects geometry, length, and error changes', () => {
    expect(sameElements([el('a:1:1')], [el('a:1:1', { rect: { ...rect, width: 9 } })])).toBe(false);
    expect(sameElements([el('a:1:1')], [])).toBe(false);
    expect(sameElements([el('a:1:1')], [el('a:1:1', { consoleErrors: ['x'] })])).toBe(false);
    expect(sameElements([el('a:1:1')], [el('b:1:1')])).toBe(false);
  });
});
