import { describe, expect, it } from 'vitest';
import { ConfigSchema } from '../../src/schema/config.js';
import { ManifestSchema } from '../../src/schema/manifest.js';
import { StyleIndexSchema } from '../../src/schema/styles.js';
import type { MeasuredElement } from '../../src/runtime/protocol.js';
import {
  createRulesEngine,
  RULE_NAMES,
  type RuleName,
  type RuleOverride,
} from '../../src/rules/index.js';

/**
 * Positive and negative cases for rules that had no direct coverage. Each case
 * runs a single rule with every other rule switched off, so it cannot pass or
 * fail because of another rule's output.
 */

interface RuleInput {
  file: string;
  selector: string;
  module?: boolean;
  line?: number;
  declarations: Array<{ property: string; value: string }>;
}

function only(name: RuleName, severity: RuleOverride): Partial<Record<RuleName, RuleOverride>> {
  const overrides: Partial<Record<RuleName, RuleOverride>> = {};
  for (const rule of RULE_NAMES) overrides[rule] = rule === name ? severity : 'off';
  return overrides;
}

function run(
  name: RuleName,
  severity: RuleOverride,
  options: {
    rules?: RuleInput[];
    tokens?: Record<string, string>;
    measuredElements?: MeasuredElement[];
    config?: Record<string, unknown>;
  },
) {
  const manifest = ManifestSchema.parse({ version: 1, tokens: options.tokens ?? {} });
  const styleIndex = StyleIndexSchema.parse({
    version: 1,
    rules: (options.rules ?? []).map((rule, index) => ({
      id: `rule-${index}`,
      file: rule.file,
      selector: rule.selector,
      module: rule.module ?? false,
      line: rule.line ?? 1,
      col: 1,
      declarations: rule.declarations.map((declaration, offset) => ({
        ...declaration,
        line: (rule.line ?? 1) + offset + 1,
        col: 3,
      })),
    })),
  });
  return createRulesEngine(
    {
      manifest,
      styleIndex,
      config: ConfigSchema.parse(options.config ?? {}),
      ...(options.measuredElements ? { measuredElements: options.measuredElements } : {}),
    },
    only(name, severity),
  ).diagnostics;
}

function measured(src: string, extra: Record<string, unknown> = {}): MeasuredElement {
  return {
    src,
    tag: 'p',
    rect: { x: 0, y: 0, width: 100, height: 20, top: 0, left: 0, right: 100, bottom: 20 },
    ...extra,
  } as MeasuredElement;
}

describe('token/duplicate', () => {
  it('reports a token defined a second time, pointing at the first definition', () => {
    const diagnostics = run('token/duplicate', 'warning', {
      rules: [
        {
          file: 'src/tokens.css',
          selector: ':root',
          declarations: [{ property: '--brand', value: '#7c3aed' }],
        },
        {
          file: 'src/theme.css',
          selector: ':root',
          declarations: [{ property: '--brand', value: '#6d28d9' }],
        },
      ],
    });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'token/duplicate',
      file: 'src/theme.css',
      confidence: 'EXTRACTED',
      message: expect.stringContaining('first at src/tokens.css:2'),
      fingerprint: 'token/duplicate:--brand:src/theme.css:src/tokens.css',
    });
  });

  it('stays quiet when every token is defined once', () => {
    const diagnostics = run('token/duplicate', 'warning', {
      rules: [
        {
          file: 'src/tokens.css',
          selector: ':root',
          declarations: [
            { property: '--brand', value: '#7c3aed' },
            { property: '--ink', value: '#111129' },
          ],
        },
        {
          file: 'src/app.css',
          selector: '.card',
          declarations: [{ property: 'color', value: 'var(--ink)' }],
        },
      ],
    });
    expect(diagnostics).toEqual([]);
  });
});

describe('token/overridden', () => {
  it('reports a literal value equal to a token and suggests the token', () => {
    const diagnostics = run('token/overridden', 'warning', {
      tokens: { '--radius-xl': '0.75rem' },
      rules: [
        {
          file: 'src/Card.module.css',
          selector: '.card',
          module: true,
          declarations: [{ property: 'border-radius', value: '0.75rem' }],
        },
      ],
    });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'token/overridden',
      confidence: 'INFERRED',
      fix: { kind: 'replace', text: 'var(--radius-xl)' },
      fingerprint: 'token/overridden:src/Card.module.css:border-radius:--radius-xl',
    });
  });

  it('stays quiet for values that use a token or match no token', () => {
    const diagnostics = run('token/overridden', 'warning', {
      tokens: { '--radius-xl': '0.75rem' },
      rules: [
        {
          file: 'src/Card.module.css',
          selector: '.card',
          module: true,
          declarations: [
            { property: 'border-radius', value: 'var(--radius-xl)' },
            { property: 'padding', value: '13px' },
          ],
        },
      ],
    });
    expect(diagnostics).toEqual([]);
  });
});

describe('selector/leak', () => {
  it('reports bare element and universal selectors in global CSS', () => {
    const diagnostics = run('selector/leak', 'info', {
      rules: [
        {
          file: 'src/global.css',
          selector: 'a',
          declarations: [{ property: 'color', value: 'red' }],
        },
        {
          file: 'src/global.css',
          selector: '*',
          line: 5,
          declarations: [{ property: 'margin', value: '0' }],
        },
        {
          file: 'src/global.css',
          selector: 'h1, h2',
          line: 9,
          declarations: [{ property: 'margin', value: '0' }],
        },
      ],
    });
    expect(diagnostics.map((d) => d.fingerprint)).toEqual([
      'selector/leak:src/global.css:a',
      'selector/leak:src/global.css:*',
      'selector/leak:src/global.css:h1, h2',
    ]);
  });

  it('ignores scoped selectors, document roots and CSS Modules', () => {
    const diagnostics = run('selector/leak', 'info', {
      rules: [
        {
          file: 'src/global.css',
          selector: '.card',
          declarations: [{ property: 'color', value: 'red' }],
        },
        {
          file: 'src/global.css',
          selector: '#app',
          declarations: [{ property: 'color', value: 'red' }],
        },
        {
          file: 'src/global.css',
          selector: ':root',
          declarations: [{ property: '--x', value: '1px' }],
        },
        {
          file: 'src/global.css',
          selector: 'body',
          declarations: [{ property: 'margin', value: '0' }],
        },
        {
          file: 'src/Card.module.css',
          selector: 'p',
          module: true,
          declarations: [{ property: 'margin', value: '0' }],
        },
      ],
    });
    expect(diagnostics).toEqual([]);
  });
});

describe('a11y/contrast', () => {
  it('reports text below 4.5:1 with the measured ratio', () => {
    const diagnostics = run('a11y/contrast', 'warning', {
      measuredElements: [
        measured('src/Notice.tsx:4:7', {
          computedColor: 'rgb(156, 163, 175)',
          computedBackgroundColor: 'rgb(255, 255, 255)',
        }),
      ],
    });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'a11y/contrast',
      file: 'src/Notice.tsx',
      confidence: 'INFERRED',
      message: expect.stringContaining('2.54:1 fails WCAG AA'),
    });
  });

  it('stays quiet for readable text and for elements without both colours', () => {
    const diagnostics = run('a11y/contrast', 'warning', {
      measuredElements: [
        measured('src/Notice.tsx:4:7', {
          computedColor: 'rgb(31, 41, 55)',
          computedBackgroundColor: 'rgb(255, 255, 255)',
        }),
        measured('src/Notice.tsx:9:7', { computedColor: 'rgb(156, 163, 175)' }),
      ],
    });
    expect(diagnostics).toEqual([]);
  });

  it('never fires during a static scan, which has no measurements', () => {
    expect(run('a11y/contrast', 'warning', {})).toEqual([]);
  });
});

describe('a11y/axe', () => {
  it('reports one finding per axe violation when enabled in config', () => {
    const diagnostics = run('a11y/axe', 'warning', {
      config: { rules: { 'a11y/axe': 'warning' } },
      measuredElements: [
        measured('src/Form.tsx:12:5', {
          tag: 'input',
          axeViolations: [
            { id: 'label', message: 'Form elements must have labels', impact: 'critical' },
            {
              id: 'color-contrast',
              message: 'Elements must have sufficient contrast',
              impact: 'serious',
            },
          ],
        }),
      ],
    });
    expect(diagnostics.map((d) => d.fingerprint)).toEqual([
      'a11y/axe:src/Form.tsx:12:5:label',
      'a11y/axe:src/Form.tsx:12:5:color-contrast',
    ]);
  });

  it('stays quiet without violations, and is off unless enabled', () => {
    expect(
      run('a11y/axe', 'warning', {
        measuredElements: [measured('src/Form.tsx:12:5', { axeViolations: [] })],
      }),
    ).toEqual([]);

    const enabledByDefault = createRulesEngine(
      {
        manifest: ManifestSchema.parse({ version: 1 }),
        styleIndex: StyleIndexSchema.parse({ version: 1, rules: [] }),
        config: ConfigSchema.parse({}),
        measuredElements: [
          measured('src/Form.tsx:12:5', {
            axeViolations: [{ id: 'label', message: 'Missing label', impact: 'critical' }],
          }),
        ],
      },
      Object.fromEntries(RULE_NAMES.filter((r) => r !== 'a11y/axe').map((r) => [r, 'off'])),
    ).diagnostics;
    expect(enabledByDefault).toEqual([]);
  });
});
