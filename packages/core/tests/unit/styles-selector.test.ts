import { describe, expect, it } from 'vitest';
import {
  compareSpecificity,
  normalizeSelector,
  specificityOf,
  splitSelectorList,
} from '../../src/styles/selector.js';

describe('splitSelectorList', () => {
  it('splits on top-level commas only', () => {
    expect(splitSelectorList('.a, .b:is(.c, .d), [data-x="a,b"]')).toEqual([
      '.a',
      ' .b:is(.c, .d)',
      ' [data-x="a,b"]',
    ]);
  });

  it('ignores commas inside nested functions', () => {
    expect(splitSelectorList('li:nth-child(2n + 1 of .a, .b), .c')).toHaveLength(2);
  });
});

describe('normalizeSelector', () => {
  it('collapses insignificant whitespace around combinators', () => {
    expect(normalizeSelector('.a   >   .b + .c')).toBe('.a>.b+.c');
    expect(normalizeSelector('.a\n\t.b')).toBe('.a .b');
  });

  it('keeps whitespace inside functions and attribute selectors', () => {
    expect(normalizeSelector(':is(.a, .b) [data-x="a b"]')).toBe(':is(.a, .b) [data-x="a b"]');
  });

  it('normalizes each selector in a list', () => {
    expect(normalizeSelector('.a  >  .b, .c')).toBe('.a>.b, .c');
  });
});

describe('specificityOf', () => {
  it('counts ids, classes, attributes, and types', () => {
    expect(specificityOf('#main .card[data-x] button')).toEqual({ id: 1, class: 2, type: 1 });
  });

  it('counts pseudo-classes and pseudo-elements', () => {
    expect(specificityOf('a:hover::before')).toEqual({ id: 0, class: 1, type: 2 });
    expect(specificityOf(':before')).toEqual({ id: 0, class: 0, type: 1 });
  });

  it('takes the most specific branch of :is and :not', () => {
    expect(specificityOf(':is(#main, .card)')).toEqual({ id: 1, class: 0, type: 0 });
    expect(specificityOf('.card:not(#main, .other)')).toEqual({ id: 1, class: 1, type: 0 });
  });

  it('gives :where zero specificity', () => {
    expect(specificityOf(':where(#main, .card) button')).toEqual({ id: 0, class: 0, type: 1 });
  });

  it('adds the most specific argument of :has', () => {
    expect(specificityOf('.card:has(> #main)')).toEqual({ id: 1, class: 1, type: 0 });
  });

  it('handles nth-child and the `of` selector list', () => {
    expect(specificityOf('li:nth-child(2n + 1)')).toEqual({ id: 0, class: 1, type: 1 });
    expect(specificityOf(':nth-child(2n of #main, .card)')).toEqual({
      id: 1,
      class: 1,
      type: 0,
    });
  });

  it('uses the most specific selector in a list', () => {
    expect(specificityOf('.a, #main, button')).toEqual({ id: 1, class: 0, type: 0 });
  });

  it('ignores the universal selector', () => {
    expect(specificityOf('* > .card')).toEqual({ id: 0, class: 1, type: 0 });
  });

  it('orders specificity lexicographically', () => {
    expect(compareSpecificity({ id: 1, class: 0, type: 0 }, { id: 0, class: 3, type: 2 })).toBe(1);
    expect(compareSpecificity({ id: 0, class: 1, type: 2 }, { id: 0, class: 1, type: 1 })).toBe(1);
    expect(compareSpecificity({ id: 0, class: 0, type: 0 }, { id: 0, class: 0, type: 0 })).toBe(0);
  });
});
