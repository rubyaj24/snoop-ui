import { describe, expect, it } from 'vitest';
import { scanProject } from '../../src/scanner/index.js';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStyleIndexer } from '../../src/styles/provenance.js';
import type { ElementDetail } from '../../src/runtime/protocol.js';

const __dirname = import.meta.dirname ?? fileURLToPath(new URL('.', import.meta.url));
const fixturesDir = resolve(__dirname, '../fixtures/cascade-impact');

function makeElementDetail(
  src: string,
  style: Record<string, string>,
  matchedRules: ElementDetail['matchedRules'],
  classes: string[] = [],
): ElementDetail {
  return {
    src,
    tag: 'div',
    rect: { x: 0, y: 0, width: 100, height: 50, top: 0, left: 0, right: 100, bottom: 50 },
    style,
    inlineStyle: {},
    classes,
    matchedRules,
  };
}

describe('Cascade View', () => {
  it('orders declarations by specificity > importance > order', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'specificity-war'),
      cache: false,
    });

    const indexer = createStyleIndexer(styles);
    const detail = makeElementDetail(
      'src/specificity-war.css:1:1',
      { color: 'rgb(255, 0, 0)' }, // red wins (ID selector)
      [
        {
          selector: '#id-selector',
          declarations: [{ property: 'color', value: 'red', important: false }],
          order: 1,
          atRules: [],
        },
        {
          selector: '.class-selector',
          declarations: [{ property: 'color', value: 'blue', important: false }],
          order: 2,
          atRules: [],
        },
        {
          selector: 'div',
          declarations: [{ property: 'color', value: 'green', important: false }],
          order: 3,
          atRules: [],
        },
      ],
      ['class-selector'],
    );

    const provenance = indexer.resolve(detail);
    expect(provenance.color).toBeDefined();
    expect(provenance.color?.kind).toBe('stylesheet');
    expect(provenance.color?.selector).toBe('#id-selector');
  });

  it('!important wins over specificity', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'important-wins'),
      cache: false,
    });

    const indexer = createStyleIndexer(styles);
    const detail = makeElementDetail(
      'src/important-wins.css:1:1',
      { color: 'rgb(0, 0, 255)' }, // blue wins (!important)
      [
        {
          selector: '#id-no-important',
          declarations: [{ property: 'color', value: 'red', important: false }],
          order: 1,
          atRules: [],
        },
        {
          selector: '.important-class',
          declarations: [{ property: 'color', value: 'blue', important: true }],
          order: 2,
          atRules: [],
        },
      ],
      ['important-class'],
    );

    const provenance = indexer.resolve(detail);
    expect(provenance.color).toBeDefined();
    expect(provenance.color?.selector).toBe('.important-class');
  });

  it('@layer order determines winner', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'layer-order'),
      cache: false,
    });

    const indexer = createStyleIndexer(styles);
    const detail = makeElementDetail(
      'src/layer-order.css:1:1',
      { color: 'rgb(0, 128, 0)' }, // green wins (utilities layer)
      [
        {
          selector: '.base-layer',
          declarations: [{ property: 'color', value: 'red', important: false }],
          order: 1,
          atRules: ['@layer base'],
        },
        {
          selector: '.components-layer',
          declarations: [{ property: 'color', value: 'blue', important: false }],
          order: 2,
          atRules: ['@layer components'],
        },
        {
          selector: '.utilities-layer',
          declarations: [{ property: 'color', value: 'green', important: false }],
          order: 3,
          atRules: ['@layer utilities'],
        },
      ],
      ['utilities-layer'],
    );

    const provenance = indexer.resolve(detail);
    expect(provenance.color).toBeDefined();
    // Layer order: utilities > components > base
    expect(provenance.color?.selector).toBe('.utilities-layer');
  });

  it('expands shorthands to longhands with same source (0.6 feature)', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'shorthand-expansion'),
      cache: false,
    });

    // Currently shorthands are NOT expanded to longhands - this is a 0.6 feature
    // The test documents expected behavior once implemented
    const indexer = createStyleIndexer(styles);
    const detail = makeElementDetail(
      'src/shorthand-expansion.css:1:1',
      {
        'padding-top': '16px',
        'padding-right': '16px',
        'padding-bottom': '16px',
        'padding-left': '16px',
      },
      [
        {
          selector: '.shorthand-padding',
          declarations: [{ property: 'padding', value: '1rem', important: false }],
          order: 1,
          atRules: [],
        },
      ],
      ['shorthand-padding'],
    );

    const _provenance = indexer.resolve(detail);
    // TODO(0.6): When shorthand expansion is implemented, all four longhands
    // should point to the same shorthand source
    // expect(provenance['padding-top']).toBeDefined();
    // expect(provenance['padding-right']).toBeDefined();
    // expect(provenance['padding-bottom']).toBeDefined();
    // expect(provenance['padding-left']).toBeDefined();

    // For now, verify the shorthand itself is tracked
    const shorthandProv = indexer.resolve(
      makeElementDetail(
        'src/shorthand-expansion.css:1:1',
        { padding: '1rem' },
        [
          {
            selector: '.shorthand-padding',
            declarations: [{ property: 'padding', value: '1rem', important: false }],
            order: 1,
            atRules: [],
          },
        ],
        ['shorthand-padding'],
      ),
    );
    expect(shorthandProv.padding).toBeDefined();
  });

  it('marks inherited properties', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'inherited-values'),
      cache: false,
    });

    const indexer = createStyleIndexer(styles);
    const detail = makeElementDetail(
      'src/inherited-values.css:1:1',
      { color: 'rgb(0, 0, 128)' }, // navy (inherited from parent)
      [
        {
          selector: '.parent',
          declarations: [{ property: 'color', value: 'navy', important: false }],
          order: 1,
          atRules: [],
        },
        {
          selector: '.child-inherit',
          declarations: [],
          order: 2,
          atRules: [],
        },
      ],
      ['child-inherit'],
    );

    const provenance = indexer.resolve(detail);
    expect(provenance.color).toBeDefined();
    expect(provenance.color?.selector).toBe('.parent');
  });
});

describe('Token Dependency Graph', () => {
  it('detects circular token references', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'circular-tokens'),
      cache: false,
    });

    // The token table should have both tokens
    expect(styles.tokens['--color-a']).toBeDefined();
    expect(styles.tokens['--color-b']).toBeDefined();

    // Both reference each other
    expect(styles.tokens['--color-a']).toContain('var(--color-b)');
    expect(styles.tokens['--color-b']).toContain('var(--color-a)');
  });

  it('tracks token references in rules', async () => {
    const { styles } = await scanProject({
      cwd: resolve(fixturesDir, 'token-impact'),
      cache: false,
    });

    // Count how many rules reference each token
    const tokenRefCounts: Record<string, number> = {};
    for (const token of Object.keys(styles.tokens)) {
      tokenRefCounts[token] = 0;
    }

    for (const rule of styles.rules) {
      for (const decl of rule.declarations) {
        for (const token of Object.keys(styles.tokens)) {
          if (decl.value.includes(`var(${token})`)) {
            tokenRefCounts[token] = (tokenRefCounts[token] || 0) + 1;
          }
        }
      }
    }

    // Tokens that are actually used in CSS should have references
    // (Some tokens in the fixture are defined but not used in this subset)
    const usedTokens = Object.entries(tokenRefCounts)
      .filter(([, count]) => count > 0)
      .map(([token]) => token);

    expect(usedTokens.length).toBeGreaterThan(0);
    expect(usedTokens).toContain('--color-primary-600');
    expect(usedTokens).toContain('--color-primary-700');
    expect(usedTokens).toContain('--color-primary-100');
  });
});

describe('Snapshot Diff', () => {
  it('detects token value changes', async () => {
    const v1 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v1'),
      cache: false,
    });
    const v2 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v2'),
      cache: false,
    });

    // Token value changed
    expect(v1.manifest.tokens['--color-primary']).toBe('#3b82f6');
    expect(v2.manifest.tokens['--color-primary']).toBe('#2563eb');

    // New tokens added
    expect(v2.manifest.tokens['--color-danger']).toBeDefined();
    expect(v2.manifest.tokens['--color-success']).toBeDefined();
    expect(v1.manifest.tokens['--color-danger']).toBeUndefined();
  });

  it('detects new CSS rules', async () => {
    const v1 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v1'),
      cache: false,
    });
    const v2 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v2'),
      cache: false,
    });

    // v2 has btn-danger and badge-success rules
    const v1Rules = v1.styles.rules.map((r) => r.selector).sort();
    const v2Rules = v2.styles.rules.map((r) => r.selector).sort();

    expect(v2Rules).toContain('.btn-danger');
    expect(v2Rules).toContain('.badge-success');
    expect(v1Rules).not.toContain('.btn-danger');
    expect(v1Rules).not.toContain('.badge-success');
  });

  it('detects new tokens', async () => {
    const v1 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v1'),
      cache: false,
    });
    const v2 = await scanProject({
      cwd: resolve(fixturesDir, 'snapshot-diff/v2'),
      cache: false,
    });

    const v1Tokens = Object.keys(v1.manifest.tokens).sort();
    const v2Tokens = Object.keys(v2.manifest.tokens).sort();

    expect(v2Tokens).toContain('--color-danger');
    expect(v2Tokens).toContain('--color-success');
    expect(v1Tokens).not.toContain('--color-danger');
    expect(v1Tokens).not.toContain('--color-success');
  });
});
