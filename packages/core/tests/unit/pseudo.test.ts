import { describe, expect, it } from 'vitest';
import { createPseudoController, buildPseudoCss } from '../../src/runtime/pseudo.js';
import { rewritePseudoSelector } from '../../src/styles/selector.js';

describe('rewritePseudoSelector', () => {
  it.each([
    ['.a:hover', '.a[data-snoop-pseudo~="hover"]'],
    ['.a:focus', '.a[data-snoop-pseudo~="focus"]'],
    ['.a:active', '.a[data-snoop-pseudo~="active"]'],
    ['.a:focus-visible', '.a[data-snoop-pseudo~="focus-visible"]'],
    ['.a:focus-within', '.a[data-snoop-pseudo~="focus-within"]'],
  ])('rewrites %s', (input, expected) => {
    expect(rewritePseudoSelector(input)).toBe(expected);
  });

  it('keeps :focus apart from :focus-visible and :focus-within', () => {
    expect(rewritePseudoSelector('.a:focus-visible:focus')).toBe(
      '.a[data-snoop-pseudo~="focus-visible"][data-snoop-pseudo~="focus"]',
    );
  });

  it('rewrites inside functional pseudo-classes and keeps the rest', () => {
    expect(rewritePseudoSelector('.btn-primary:hover:not(:disabled)')).toBe(
      '.btn-primary[data-snoop-pseudo~="hover"]:not(:disabled)',
    );
    expect(rewritePseudoSelector('.a:hover::after')).toBe('.a[data-snoop-pseudo~="hover"]::after');
  });

  it('ignores escaped colons in utility class names', () => {
    expect(rewritePseudoSelector('.hover\\:bg-red')).toBeUndefined();
    expect(rewritePseudoSelector('.hover\\:bg-red:hover')).toBe(
      '.hover\\:bg-red[data-snoop-pseudo~="hover"]',
    );
  });

  it('returns undefined for selectors without a forceable pseudo-class', () => {
    expect(rewritePseudoSelector('.a:disabled')).toBeUndefined();
    expect(rewritePseudoSelector('.a:first-child')).toBeUndefined();
    expect(rewritePseudoSelector('.focused')).toBeUndefined();
  });
});

function styleRule(selectorText: string, cssText: string) {
  return { selectorText, style: { cssText } };
}

function sheet(rules: unknown[], ownerNode: unknown = { hasAttribute: () => false }) {
  return { disabled: false, ownerNode, cssRules: rules };
}

describe('buildPseudoCss', () => {
  it('copies only rules with a forceable pseudo-class, rewriting just those selectors', () => {
    const doc = {
      styleSheets: [
        sheet([
          styleRule('.a', 'color: red;'),
          styleRule('.a:hover, .b, .c:focus-visible', 'color: blue;'),
          styleRule('.d:disabled', 'opacity: 0.5;'),
        ]),
      ],
    } as unknown as Document;

    expect(buildPseudoCss(doc)).toBe(
      '.a[data-snoop-pseudo~="hover"], .c[data-snoop-pseudo~="focus-visible"] { color: blue; }',
    );
  });

  it('keeps the at-rule prefixes of nested rules', () => {
    const doc = {
      styleSheets: [
        sheet([
          {
            media: { mediaText: '(hover: hover)' },
            cssRules: [
              {
                conditionText: 'display: grid',
                constructor: { name: 'CSSSupportsRule' },
                cssRules: [styleRule('.a:hover', 'color: blue;')],
              },
            ],
          },
        ]),
      ],
    } as unknown as Document;

    expect(buildPseudoCss(doc)).toBe(
      '@media (hover: hover) { @supports display: grid { .a[data-snoop-pseudo~="hover"] { color: blue; } } }',
    );
  });

  it('copies natively nested rules, resolving & against the parent', () => {
    const doc = {
      styleSheets: [
        sheet([
          {
            selectorText: '.hover\\:x',
            style: { cssText: '' },
            cssRules: [
              {
                selectorText: '&:hover',
                style: { cssText: '' },
                cssRules: [
                  {
                    media: { mediaText: '(hover: hover)' },
                    cssRules: [{ style: { cssText: 'color: red;' } }],
                  },
                ],
              },
              styleRule('.child:focus', 'color: blue;'),
            ],
          },
        ]),
      ],
    } as unknown as Document;

    expect(buildPseudoCss(doc)).toBe(
      '@media (hover: hover) { :is(.hover\\:x)[data-snoop-pseudo~="hover"] { color: red; } }\n' +
        ':is(.hover\\:x) .child[data-snoop-pseudo~="focus"] { color: blue; }',
    );
  });

  it('skips cross-origin sheets and the agent sheet', () => {
    const blocked = {
      disabled: false,
      ownerNode: { hasAttribute: () => false },
      get cssRules(): never {
        throw new DOMException('blocked', 'SecurityError');
      },
    };
    const own = sheet([styleRule('.a:hover', 'color: red;')], {
      hasAttribute: (name: string) => name === 'data-snoop-pseudo-style',
    });
    const doc = { styleSheets: [blocked, own] } as unknown as Document;

    expect(buildPseudoCss(doc)).toBe('');
  });
});

describe('createPseudoController', () => {
  function fakeDocument() {
    const attributes = new Map<string, Map<string, string>>();
    const elements = new Map<
      string,
      {
        id: string;
        setAttribute(n: string, v: string): void;
        removeAttribute(n: string): void;
        getAttribute(n: string): string | null;
      }
    >();
    const make = (id: string) => {
      const own = new Map<string, string>();
      attributes.set(id, own);
      const element = {
        id,
        setAttribute: (name: string, value: string) => void own.set(name, value),
        removeAttribute: (name: string) => void own.delete(name),
        getAttribute: (name: string) => own.get(name) ?? null,
      };
      elements.set(id, element);
      return element;
    };
    const style = { isConnected: true, textContent: '', setAttribute() {} };
    const doc = {
      styleSheets: [sheet([styleRule('.a:hover', 'color: blue;')])],
      head: { appendChild() {} },
      createElement: () => style,
      querySelectorAll: () =>
        [...elements.values()].filter((e) => e.getAttribute('data-snoop-pseudo') !== null),
    } as unknown as Document;
    return { doc, make, style };
  }

  it('sets the attribute and the stylesheet, and clears both', () => {
    const { doc, make, style } = fakeDocument();
    const el = make('a');
    const controller = createPseudoController(doc, (src) =>
      src === 'a' ? (el as unknown as Element) : undefined,
    );

    controller.toggle('a', 'hover', true);
    controller.toggle('a', 'focus', true);
    expect(el.getAttribute('data-snoop-pseudo')).toBe('hover focus');
    expect(style.textContent).toContain('[data-snoop-pseudo~="hover"]');

    controller.toggle('a', 'hover', false);
    expect(el.getAttribute('data-snoop-pseudo')).toBe('focus');

    controller.clear();
    expect(el.getAttribute('data-snoop-pseudo')).toBeNull();
    expect(style.textContent).toBe('');
    expect(controller.states('a')).toEqual([]);
  });

  it('rebuilds the stylesheet when the page CSS changed', () => {
    const { doc, make, style } = fakeDocument();
    const el = make('a');
    const controller = createPseudoController(doc, () => el as unknown as Element);

    controller.toggle('a', 'hover', true);
    expect(style.textContent).toContain('color: blue');

    (doc.styleSheets as unknown as unknown[]).length = 0;
    (doc.styleSheets as unknown as unknown[]).push(
      sheet([styleRule('.a:hover', 'color: green;'), styleRule('.b:hover', 'color: red;')]),
    );
    controller.apply();
    expect(style.textContent).toContain('color: green');
  });

  it('moves the forced state to a newly toggled element and re-applies after a re-render', () => {
    const { doc, make } = fakeDocument();
    let first = make('a');
    const second = make('b');
    const lookup = (src: string) =>
      (src === 'a' ? first : src === 'b' ? second : undefined) as unknown as Element | undefined;
    const controller = createPseudoController(doc, lookup);

    controller.toggle('a', 'hover', true);
    controller.toggle('b', 'active', true);
    expect(first.getAttribute('data-snoop-pseudo')).toBeNull();
    expect(second.getAttribute('data-snoop-pseudo')).toBe('active');

    controller.toggle('a', 'hover', true);
    first = make('a2');
    controller.apply();
    expect(first.getAttribute('data-snoop-pseudo')).toBe('hover');
  });
});
