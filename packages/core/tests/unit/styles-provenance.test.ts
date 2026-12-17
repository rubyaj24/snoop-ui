import { describe, expect, it } from 'vitest';
import type { ElementDetail } from '../../src/runtime/protocol.js';
import type { InlineStyle, StyleIndex, StyleRule } from '../../src/schema/styles.js';
import { STYLE_INDEX_VERSION } from '../../src/schema/version.js';
import { createStyleIndexer } from '../../src/styles/provenance.js';

function rule(overrides: Partial<StyleRule> = {}): StyleRule {
  return {
    id: 'rule-1',
    file: 'src/app.css',
    selector: '.card',
    declarations: [{ property: 'padding', value: '16px', important: false, line: 3, col: 3 }],
    atRules: [],
    module: false,
    line: 2,
    col: 1,
    ...overrides,
  };
}

function inline(overrides: Partial<InlineStyle> = {}): InlineStyle {
  return {
    src: 'src/Button.tsx:10:5',
    file: 'src/Button.tsx',
    range: { start: { line: 10, col: 5 }, end: { line: 10, col: 40 } },
    confidence: 'EXTRACTED',
    ...overrides,
  };
}

function index(overrides: Partial<StyleIndex> = {}): StyleIndex {
  return {
    version: STYLE_INDEX_VERSION,
    tokens: {},
    rules: [],
    inlineStyles: [],
    tailwind: false,
    errors: [],
    ...overrides,
  };
}

function detail(overrides: Partial<ElementDetail> = {}): ElementDetail {
  return {
    src: 'src/Card.tsx:12:7',
    tag: 'div',
    rect: { x: 0, y: 0, width: 100, height: 40, top: 0, left: 0, right: 100, bottom: 40 },
    style: {},
    classes: [],
    inlineStyle: {},
    matchedRules: [],
    ...overrides,
  };
}

describe('createStyleIndexer', () => {
  it('resolves an inline style to the JSX attribute', () => {
    const provenance = createStyleIndexer(index({ inlineStyles: [inline()] })).resolve(
      detail({
        src: 'src/Button.tsx:10:5',
        style: { padding: '8px' },
        inlineStyle: { padding: '8px' },
      }),
    );

    expect(provenance.padding).toEqual({
      kind: 'inline',
      file: 'src/Button.tsx',
      line: 10,
      col: 5,
      selector: 'style',
      confidence: 'EXTRACTED',
    });
  });

  it('resolves a global CSS declaration to its source line', () => {
    const provenance = createStyleIndexer(index({ rules: [rule()] })).resolve(
      detail({
        style: { padding: '16px' },
        matchedRules: [
          {
            selector: '.card',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding).toEqual({
      kind: 'stylesheet',
      file: 'src/app.css',
      line: 3,
      col: 3,
      selector: '.card',
      confidence: 'EXTRACTED',
    });
  });

  it('prefers a declaration with the matching value', () => {
    const stylesheetRule = rule({
      declarations: [
        { property: 'padding', value: '8px', important: false, line: 3, col: 3 },
        { property: 'padding', value: '16px', important: false, line: 4, col: 3 },
      ],
    });

    const provenance = createStyleIndexer(index({ rules: [stylesheetRule] })).resolve(
      detail({
        style: { padding: '16px' },
        matchedRules: [
          {
            selector: '.card',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding?.line).toBe(4);
  });

  it('marks the same selector written in several places as INFERRED', () => {
    const provenance = createStyleIndexer(
      index({
        rules: [rule({ file: 'src/a.css', line: 2 }), rule({ file: 'src/b.css', line: 8 })],
      }),
    ).resolve(
      detail({
        style: { padding: '16px' },
        matchedRules: [
          {
            selector: '.card',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding).toMatchObject({
      kind: 'stylesheet',
      confidence: 'INFERRED',
      candidates: 2,
    });
  });

  it('maps CSS Modules through the generated runtime selector', () => {
    const moduleRule = rule({
      file: 'src/Card.module.css',
      selector: '.card',
      runtimeSelector: '._card_x_1',
      module: true,
    });

    const provenance = createStyleIndexer(index({ rules: [moduleRule] })).resolve(
      detail({
        style: { padding: '16px' },
        classes: ['_card_x_1'],
        matchedRules: [
          {
            selector: '._card_x_1',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding).toMatchObject({
      kind: 'css-module',
      file: 'src/Card.module.css',
      line: 3,
      col: 3,
      confidence: 'EXTRACTED',
    });
  });

  it('labels a Tailwind utility with the element source and INFERRED', () => {
    const provenance = createStyleIndexer(index({ tailwind: true })).resolve(
      detail({
        src: 'src/Card.tsx:12:7',
        style: { padding: '16px' },
        classes: ['p-4'],
        matchedRules: [
          {
            selector: '.p-4',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 9,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding).toEqual({
      kind: 'tailwind',
      file: 'src/Card.tsx',
      line: 12,
      col: 7,
      selector: '.p-4',
      confidence: 'INFERRED',
    });
  });

  it('reports an unmatched declaration as unknown', () => {
    const provenance = createStyleIndexer(index()).resolve(
      detail({
        style: { padding: '16px' },
        matchedRules: [
          {
            selector: '.mystery',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding).toEqual({
      kind: 'unknown',
      selector: '.mystery',
      confidence: 'INFERRED',
    });
  });

  it('lets an inline declaration win over a normal stylesheet rule', () => {
    const provenance = createStyleIndexer(
      index({ rules: [rule()], inlineStyles: [inline()] }),
    ).resolve(
      detail({
        src: 'src/Button.tsx:10:5',
        style: { padding: '8px' },
        inlineStyle: { padding: '8px' },
        matchedRules: [
          {
            selector: '.card',
            declarations: [{ property: 'padding', value: '16px', important: false }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding?.kind).toBe('inline');
  });

  it('lets an !important stylesheet rule win over an inline declaration', () => {
    const importantRule = rule({
      declarations: [{ property: 'padding', value: '16px', important: true, line: 3, col: 3 }],
    });

    const provenance = createStyleIndexer(
      index({ rules: [importantRule], inlineStyles: [inline()] }),
    ).resolve(
      detail({
        src: 'src/Button.tsx:10:5',
        style: { padding: '16px' },
        inlineStyle: { padding: '8px' },
        matchedRules: [
          {
            selector: '.card',
            declarations: [{ property: 'padding', value: '16px', important: true }],
            order: 1,
            atRules: [],
          },
        ],
      }),
    );

    expect(provenance.padding?.kind).toBe('stylesheet');
  });

  it('ignores properties that are not in the curated computed style', () => {
    const provenance = createStyleIndexer(index({ rules: [rule()] })).resolve(
      detail({ style: { color: 'red' } }),
    );

    expect(provenance).toEqual({});
  });
});
