import { describe, expect, it } from 'vitest';
import { parseStyleSheet, rewriteClasses } from '../../src/styles/css.js';

const source = `@import "tailwindcss";

@theme {
  --color-accent: #2f6feb;
}

.card, .brand {
  padding: 16px;
  color: var(--color-ink) !important;
}

@media (min-width: 40rem) {
  .card {
    padding: 24px;
  }
}

@keyframes fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
`;

describe('parseStyleSheet', () => {
  it('extracts rules, declarations, and source locations', () => {
    const parsed = parseStyleSheet('src/app.css', source);

    expect(parsed.rules).toHaveLength(2);

    const [base, narrow] = parsed.rules;
    expect(base).toMatchObject({
      file: 'src/app.css',
      selector: '.card, .brand',
      module: false,
      line: 7,
      col: 1,
      atRules: [],
    });
    expect(base?.declarations).toEqual([
      { property: 'padding', value: '16px', important: false, line: 8, col: 3 },
      { property: 'color', value: 'var(--color-ink)', important: true, line: 9, col: 3 },
    ]);

    expect(narrow).toMatchObject({
      selector: '.card',
      line: 13,
      col: 3,
      atRules: ['@media (min-width: 40rem)'],
    });
  });

  it('extracts custom properties and Tailwind markers', () => {
    const parsed = parseStyleSheet('src/app.css', source);

    expect(parsed.tokens).toEqual({ '--color-accent': '#2f6feb' });
    expect(parsed.tailwind).toBe(true);
    expect(parsed.theme).toBe(true);
  });

  it('ignores keyframe steps and `composes`', () => {
    const parsed = parseStyleSheet(
      'src/Card.module.css',
      `.card {
  composes: base;
  color: red;
}

@keyframes fade {
  from { opacity: 0; }
}
`,
    );

    expect(parsed.rules).toHaveLength(1);
    expect(parsed.rules[0]?.selector).toBe('.card');
    expect(parsed.rules[0]?.declarations.map((declaration) => declaration.property)).toEqual([
      'color',
    ]);
  });

  it('rewrites module selectors with the generated class map', () => {
    const parsed = parseStyleSheet(
      'src/Card.module.css',
      `.card, .brand:hover {
  color: red;
}
`,
      { classMap: { card: '_card_x_1', brand: '_brand_x_2' } },
    );

    expect(parsed.rules[0]?.selector).toBe('.card, .brand:hover');
    expect(parsed.rules[0]?.runtimeSelector).toBe('._card_x_1, ._brand_x_2:hover');
    expect(parsed.rules[0]?.module).toBe(true);
  });

  it('keeps `@supports` and `@layer` wrappers in order', () => {
    const parsed = parseStyleSheet(
      'src/app.css',
      `@layer utilities {
  @supports (display: grid) {
    .grid { display: grid; }
  }
}
`,
    );

    expect(parsed.rules[0]?.atRules).toEqual(['@layer utilities', '@supports (display: grid)']);
  });
});

describe('rewriteClasses', () => {
  it('renames only known classes', () => {
    expect(rewriteClasses('.card .brand', { card: '_card_x_1' })).toBe('._card_x_1 .brand');
  });

  it('returns the selector unchanged when it cannot be parsed', () => {
    expect(rewriteClasses('.card:is(', { card: '_card_x_1' })).toBe('.card:is(');
  });
});
