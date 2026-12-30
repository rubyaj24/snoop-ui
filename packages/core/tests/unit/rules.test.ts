import { describe, expect, it } from 'vitest';
import { ConfigSchema } from '../../src/schema/config.js';
import { ManifestSchema } from '../../src/schema/manifest.js';
import { StyleIndexSchema } from '../../src/schema/styles.js';
import type { MeasuredElement, Rect } from '../../src/runtime/protocol.js';
import {
  createRulesEngine,
  MEASURED_RULE_NAMES,
  runMeasuredRules,
  RULE_NAMES,
  type RuleContext,
  type RuleOverride,
} from '../../src/rules/index.js';

function rect(left: number, top: number, width = 40, height = 20): Rect {
  return {
    x: left,
    y: top,
    width,
    height,
    top,
    left,
    right: left + width,
    bottom: top + height,
  };
}

function element(src: string, tag: string, box: Rect): MeasuredElement {
  return { src, tag, rect: box };
}

function context(
  options: {
    line?: number;
    declarations?: Array<{ property: string; value: string; line?: number }>;
    tokens?: Record<string, string>;
    config?: Record<string, unknown>;
    measuredElements?: MeasuredElement[];
    nodes?: unknown[];
  } = {},
): RuleContext {
  const line = options.line ?? 4;
  const declarations = options.declarations ?? [
    { property: 'padding', value: '16px', line },
    { property: 'gap', value: '18px', line: line + 1 },
    { property: 'color', value: 'var(--color-ink)' },
  ];

  return {
    manifest: ManifestSchema.parse({
      version: 1,
      tokens: options.tokens ?? { '--spacing-4': '16px', '--color-ink-2': '#222222' },
      ...(options.nodes ? { nodes: options.nodes } : {}),
    }),
    styleIndex: StyleIndexSchema.parse({
      version: 1,
      rules: [
        {
          id: 'rule-1',
          file: 'src/app.css',
          selector: '.card',
          line,
          col: 1,
          declarations: declarations.map((declaration, index) => ({
            property: declaration.property,
            value: declaration.value,
            line: declaration.line ?? line + index,
            col: 3,
          })),
        },
      ],
    }),
    config: ConfigSchema.parse(options.config ?? { tolerance: { px: 2 } }),
    ...(options.measuredElements ? { measuredElements: options.measuredElements } : {}),
  };
}

describe('RULE_NAMES', () => {
  it('exposes every shipped rule', () => {
    expect(RULE_NAMES).toEqual([
      'token/hardcoded-match',
      'token/near-match',
      'token/undefined-var',
      'layout/proximity',
      'style/redundant-rules',
      'token/duplicate',
      'token/overridden',
      'selector/leak',
      'prop/missing-required',
      'render/error',
      'console/error',
      'image/failed',
      'layout/zero-size',
      'layout/overflow',
      'a11y/contrast',
      'a11y/axe',
      'component/extract-candidate',
    ]);
  });
});

describe('createRulesEngine', () => {
  it('reports token problems with stable fingerprints', () => {
    const result = createRulesEngine(context(), {
      'token/duplicate': 'off',
      'token/overridden': 'off',
      'selector/leak': 'off',
      'prop/missing-required': 'off',
      'render/error': 'off',
      'console/error': 'off',
      'image/failed': 'off',
      'layout/zero-size': 'off',
      'layout/overflow': 'off',
      'a11y/contrast': 'off',
      'a11y/axe': 'off',
    });

    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'token/hardcoded-match',
      'token/near-match',
      'token/undefined-var',
    ]);
    expect(result.diagnostics[0]).toMatchObject({
      severity: 'warning',
      confidence: 'EXTRACTED',
      fix: { kind: 'replace', text: 'var(--spacing-4)' },
      fingerprint: 'token/hardcoded-match:src/app.css:padding:16px',
    });
    expect(result.diagnostics[1]).toMatchObject({
      severity: 'info',
      confidence: 'INFERRED',
      message: expect.stringContaining('close to --spacing-4'),
    });
    expect(result.diagnostics[2]).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('Did you mean --color-ink-2?'),
    });

    const overrides: Partial<Record<string, RuleOverride>> = {
      'token/duplicate': 'off',
      'token/overridden': 'off',
      'selector/leak': 'off',
      'prop/missing-required': 'off',
      'render/error': 'off',
      'console/error': 'off',
      'image/failed': 'off',
      'layout/zero-size': 'off',
      'layout/overflow': 'off',
      'a11y/contrast': 'off',
      'a11y/axe': 'off',
    };
    const shifted = createRulesEngine(context({ line: 40 }), overrides);
    expect(shifted.diagnostics.map((diagnostic) => diagnostic.fingerprint)).toEqual(
      result.diagnostics.map((diagnostic) => diagnostic.fingerprint),
    );
  });

  it('does not report token definitions or values that already use tokens', () => {
    const result = createRulesEngine(
      context({
        tokens: { '--spacing-4': '16px', '--color-ink': '#111111' },
        declarations: [
          { property: '--spacing-4', value: '16px' },
          { property: 'padding', value: 'var(--spacing-4)' },
          { property: 'color', value: '#111111' },
        ],
      }),
    );

    const hardcoded = result.diagnostics.filter(
      (diagnostic) => diagnostic.code === 'token/hardcoded-match',
    );
    expect(hardcoded).toHaveLength(1);
    expect(hardcoded[0]?.fix?.text).toBe('var(--color-ink)');
  });

  it('applies configured severities and allows rules to be switched off', () => {
    const result = createRulesEngine(
      context({
        config: {
          tolerance: { px: 2 },
          rules: {
            'token/hardcoded-match': 'error',
            'token/near-match': 'off',
            'token/duplicate': 'off',
            'token/overridden': 'off',
            'selector/leak': 'off',
            'prop/missing-required': 'off',
            'render/error': 'off',
            'console/error': 'off',
            'image/failed': 'off',
            'layout/zero-size': 'off',
            'layout/overflow': 'off',
            'a11y/contrast': 'off',
            'a11y/axe': 'off',
          },
        },
      }),
    );

    expect(result.diagnostics.map((diagnostic) => diagnostic.code)).toEqual([
      'token/hardcoded-match',
      'token/undefined-var',
    ]);
    expect(result.diagnostics[0]?.severity).toBe('error');
  });

  it('honours explicit caller overrides', () => {
    const disabled = createRulesEngine(context(), { 'token/hardcoded-match': false });
    expect(disabled.diagnostics.some((item) => item.code === 'token/hardcoded-match')).toBe(false);

    const turnedOff = createRulesEngine(context(), { 'token/hardcoded-match': 'off' });
    expect(turnedOff.diagnostics.some((item) => item.code === 'token/hardcoded-match')).toBe(false);

    const overridden = createRulesEngine(context(), { 'token/near-match': 'warning' });
    expect(overridden.diagnostics.find((item) => item.code === 'token/near-match')?.severity).toBe(
      'warning',
    );
  });

  it('finds redundant rules regardless of declaration order', () => {
    const base = context();
    const withDuplicate = {
      ...base,
      styleIndex: StyleIndexSchema.parse({
        version: 1,
        rules: [
          ...base.styleIndex.rules,
          {
            id: 'rule-2',
            file: 'src/button.css',
            selector: '.button',
            line: 9,
            col: 1,
            declarations: [
              { property: 'gap', value: '18px', line: 10, col: 3 },
              { property: 'padding', value: '16px', line: 11, col: 3 },
              { property: 'color', value: 'var(--color-ink)', line: 12, col: 3 },
            ],
          },
        ],
      }),
    };

    const diagnostics = createRulesEngine(withDuplicate, {
      'token/hardcoded-match': false,
      'token/near-match': false,
      'token/undefined-var': false,
      'token/duplicate': false,
      'token/overridden': false,
      'selector/leak': false,
      'prop/missing-required': false,
      'render/error': false,
      'console/error': false,
      'image/failed': false,
      'layout/zero-size': false,
      'layout/overflow': false,
      'a11y/contrast': false,
      'a11y/axe': false,
    }).diagnostics;

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'style/redundant-rules',
      severity: 'warning',
      confidence: 'EXTRACTED',
      file: 'src/button.css',
      message: expect.stringContaining('src/app.css'),
      range: { start: { line: 9, col: 1 }, end: { line: 9, col: 8 } },
    });
  });

  it('does not report layout proximity without measurements', () => {
    const diagnostics = createRulesEngine(context()).diagnostics.filter(
      (diagnostic) => diagnostic.code === 'layout/proximity',
    );

    expect(diagnostics).toEqual([]);
  });

  it('reports nearby measured elements but ignores containment and stable distances', () => {
    const first = element('src/App.tsx:10:2', 'button', rect(100, 100));
    const second = element('src/App.tsx:20:2', 'button', rect(144, 100));
    const nested = element('src/App.tsx:30:2', 'span', rect(110, 105, 10, 5));
    const far = element('src/App.tsx:40:2', 'div', rect(300, 300));
    const input = context({
      measuredElements: [first, second, nested, far],
      config: { layoutProximity: { px: 5 } },
    });

    const near = createRulesEngine(input, {
      'token/hardcoded-match': false,
      'token/near-match': false,
      'token/undefined-var': false,
      'style/redundant-rules': false,
      'token/duplicate': false,
      'token/overridden': false,
      'selector/leak': false,
      'prop/missing-required': false,
      'render/error': false,
      'console/error': false,
      'image/failed': false,
      'layout/zero-size': false,
      'layout/overflow': false,
      'a11y/contrast': false,
      'a11y/axe': false,
    }).diagnostics;

    expect(near.map((diagnostic) => diagnostic.message)).toEqual([
      expect.stringContaining('horizontal proximity (4px / 0px)'),
    ]);
    expect(near[0]).toMatchObject({
      code: 'layout/proximity',
      severity: 'info',
      confidence: 'INFERRED',
      file: 'src/App.tsx',
      range: { start: { line: 10, col: 2 }, end: { line: 10, col: 3 } },
      message: expect.stringContaining('horizontal proximity (4px / 0px)'),
      fingerprint: 'layout/proximity:src/App.tsx:button@10:2:src/App.tsx:button@20:2:horizontal',
    });

    const shifted = createRulesEngine(
      {
        ...input,
        measuredElements: [
          first,
          element('src/App.tsx:20:2', 'button', rect(145, 100)),
          nested,
          far,
        ],
      },
      {
        'token/hardcoded-match': false,
        'token/near-match': false,
        'token/undefined-var': false,
        'style/redundant-rules': false,
      },
    ).diagnostics;

    expect(shifted[0]?.fingerprint).toBe(near[0]?.fingerprint);
  });
});

describe('layout/proximity corner case', () => {
  it('reports diagonally adjacent elements as corner proximity', () => {
    const input = context({
      measuredElements: [
        element('src/App.tsx:10:2', 'button', rect(0, 0, 20, 20)),
        element('src/App.tsx:20:2', 'button', rect(24, 24, 20, 20)),
      ],
      config: { layoutProximity: { px: 5 } },
    });

    const diagnostics = createRulesEngine(input, {
      'token/hardcoded-match': false,
      'token/near-match': false,
      'token/undefined-var': false,
      'style/redundant-rules': false,
      'token/duplicate': false,
      'token/overridden': false,
      'selector/leak': false,
      'prop/missing-required': false,
      'render/error': false,
      'console/error': false,
      'image/failed': false,
      'layout/zero-size': false,
      'layout/overflow': false,
      'a11y/contrast': false,
      'a11y/axe': false,
    }).diagnostics;

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.message).toContain('corner proximity (4px / 4px)');
  });
});

describe('runMeasuredRules', () => {
  const small = rect(0, 0, 0, 10);
  const measured: MeasuredElement[] = [
    { ...element('src/A.tsx:1:1', 'div', small) },
    { ...element('src/B.tsx:2:2', 'section', rect(500, 500)), consoleErrors: ['boom'] },
    { ...element('src/C.tsx:3:3', 'img', rect(0, 400)), naturalWidth: 0 },
    { ...element('src/D.tsx:4:4', 'div', rect(0, 800)), errorBoundary: true },
    {
      ...element('src/E.tsx:5:5', 'ul', rect(900, 900)),
      ...({ overflow: 'auto' } as object),
    },
    element('src/F.tsx:6:6', 'button', rect(100, 100)),
    element('src/G.tsx:7:7', 'button', rect(144, 100)),
    // A selected element's detail: computed colours and axe results.
    {
      ...element('src/H.tsx:8:8', 'p', rect(300, 300)),
      ...({
        computedColor: 'rgb(156, 163, 175)',
        computedBackgroundColor: 'rgb(255, 255, 255)',
        axeViolations: [
          { id: 'label', message: 'Form elements must have labels', impact: 'critical' },
        ],
      } as object),
    },
  ];

  function codes(overrides: Parameters<typeof runMeasuredRules>[1] = {}, config = {}): string[] {
    return runMeasuredRules(
      context({
        measuredElements: measured,
        config: { layoutProximity: { px: 5 }, rules: { 'a11y/axe': 'warning' }, ...config },
        declarations: [{ property: 'padding', value: '16px' }],
      }),
      overrides,
    ).diagnostics.map((diagnostic) => diagnostic.code);
  }

  it('fires every measured rule on positive input and no static rule', () => {
    expect(new Set(codes())).toEqual(new Set(MEASURED_RULE_NAMES));
  });

  it('reports render/error only for an element marked as an error boundary fallback', () => {
    const renderErrors = (measuredElements: MeasuredElement[]) =>
      runMeasuredRules(context({ measuredElements })).diagnostics.filter(
        (d) => d.code === 'render/error',
      );
    expect(
      renderErrors([{ ...element('src/D.tsx:4:4', 'p', rect(0, 0)), errorBoundary: true }]),
    ).toHaveLength(1);
    // A failed image and an unmarked fallback are not render errors.
    expect(
      renderErrors([
        { ...element('src/C.tsx:3:3', 'img', rect(0, 400)), naturalWidth: 0 },
        { ...element('src/E.tsx:5:5', 'div', rect(0, 0)), errorBoundary: false },
      ]),
    ).toEqual([]);
  });

  it('stays quiet on clean measurements', () => {
    const clean = runMeasuredRules(
      context({ measuredElements: [element('src/A.tsx:1:1', 'div', rect(0, 0, 50, 50))] }),
    );
    expect(clean.diagnostics).toEqual([]);
    expect(runMeasuredRules(context()).diagnostics).toEqual([]);
  });

  it('honours severity overrides and off from config and callers', () => {
    const result = runMeasuredRules(context({ measuredElements: measured }), {
      'layout/zero-size': 'error',
    });
    expect(result.diagnostics.find((d) => d.code === 'layout/zero-size')?.severity).toBe('error');

    const configured = runMeasuredRules(
      context({ measuredElements: measured, config: { rules: { 'console/error': 'off' } } }),
    );
    expect(configured.diagnostics.some((d) => d.code === 'console/error')).toBe(false);

    expect(codes({ 'image/failed': false })).not.toContain('image/failed');
  });

  it('uses line independent fingerprints that match across routes', () => {
    const moved = runMeasuredRules(
      context({
        measuredElements: [{ ...element('src/A.tsx:90:7', 'div', small) }],
      }),
    ).diagnostics;
    expect(moved[0]?.fingerprint).toBe('layout/zero-size:src/A.tsx:div@90:7:0x10');
  });

  it('keeps same-tag elements distinct and stable across route, set and line shifts', () => {
    const node = (start: number, end: number) => ({
      id: 'src/A.tsx#A',
      kind: 'component',
      name: 'A',
      file: 'src/A.tsx',
      loc: { start: { line: start, col: 1 }, end: { line: end, col: 1 } },
    });
    const run = (nodeStart: number, srcs: string[]) =>
      new Map(
        runMeasuredRules(
          context({
            nodes: [node(nodeStart, nodeStart + 40)],
            measuredElements: srcs.map((src) => element(src, 'div', small)),
          }),
        ).diagnostics.map((d) => [d.range.start.line, d.fingerprint]),
      );

    const both = run(5, ['src/A.tsx:10:3', 'src/A.tsx:20:3']);
    expect(new Set(both.values()).size).toBe(2);

    // A route that renders only the second element keeps its fingerprint.
    const only = run(5, ['src/A.tsx:20:3']);
    expect(only.get(20)).toBe(both.get(20));

    // Edits above the component shift every line and keep the identity.
    const shifted = run(15, ['src/A.tsx:20:3', 'src/A.tsx:30:3']);
    expect(shifted.get(20)).toBe(both.get(10));
    expect(shifted.get(30)).toBe(both.get(20));
  });
});
