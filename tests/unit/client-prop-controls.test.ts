import { describe, expect, it } from 'vitest';
import type { Prop } from '@snoopui/core/schema/manifest.js';
import {
  appendCall,
  boundCallArgs,
  deliverableOverrides,
  controlFor,
  effectiveValue,
  formatCall,
  functionMarker,
  overrideSummary,
  parseControlInput,
  planControls,
  propsMessage,
  splitUnion,
  variantGroups,
  withOverride,
  withoutOverride,
  withOverrides,
} from '../../src/client/prop-controls-model.js';

function prop(name: string, type: string | undefined, extra: Partial<Prop> = {}): Prop {
  return { name, required: false, ...(type === undefined ? {} : { type }), ...extra };
}

describe('controlFor', () => {
  it.each([
    ['string', 'string'],
    ['number', 'number'],
    ['boolean', 'boolean'],
    ['React.ReactNode', 'node'],
    ['string | undefined', 'string'],
    ['(id: string) => void', 'function'],
    ['React.MouseEventHandler<HTMLButtonElement>', 'function'],
    ['Post', 'json'],
    ['string[]', 'json'],
    ['Array<number>', 'json'],
    ['{ id: string; run: () => void }', 'json'],
    ['Record<string, number>', 'json'],
    ['string | number', 'json'],
  ])('%s becomes a %s control', (type, kind) => {
    expect(controlFor(prop('p', type)).kind).toBe(kind);
  });

  it('builds a select from string and number literal unions', () => {
    const spec = controlFor(prop('variant', "'primary' | 'ghost' | undefined"));
    expect(spec.kind).toBe('select');
    expect(spec.options).toEqual(['primary', 'ghost']);
    expect(controlFor(prop('cols', '1 | 2 | 3')).options).toEqual([1, 2, 3]);
  });

  it('gives types that cannot be JSON a read-only reason', () => {
    for (const type of ['React.Ref<HTMLDivElement>', 'HTMLElement', 'Date', 'typeof x', 'T']) {
      const spec = controlFor(prop('p', type));
      expect(spec.kind, type).toBe('readonly');
      expect(spec.reason).toBeTruthy();
    }
  });

  it('falls back on name and default when the scanner found no type', () => {
    expect(controlFor(prop('onClose', undefined)).kind).toBe('function');
    expect(controlFor(prop('children', undefined)).kind).toBe('node');
    expect(controlFor(prop('className', undefined, { defaultValue: "''" })).kind).toBe('string');
    expect(controlFor(prop('open', undefined, { defaultValue: 'false' })).kind).toBe('boolean');
    const unknown = controlFor(prop('mystery', undefined));
    expect(unknown.kind).toBe('readonly');
    expect(unknown.reason).toMatch(/did not detect a type/);
  });

  it('keeps required, type and default on the spec', () => {
    expect(
      planControls([prop('a', 'string', { required: true, defaultValue: "'x'" })])[0],
    ).toMatchObject({
      name: 'a',
      required: true,
      defaultValue: "'x'",
    });
    expect(planControls(undefined)).toEqual([]);
  });
});

describe('splitUnion', () => {
  it('ignores bars inside quotes, generics and arrow functions', () => {
    expect(splitUnion("'a|b' | Array<'x' | 'y'> | (() => void)")).toEqual([
      "'a|b'",
      "Array<'x' | 'y'>",
      '(() => void)',
    ]);
  });
});

describe('parseControlInput', () => {
  const json = controlFor(prop('post', 'Post'));
  const array = controlFor(prop('tags', 'string[]'));

  it('parses valid JSON and reports invalid JSON in plain language', () => {
    expect(parseControlInput(json, '{ "id": "p1", "likes": 128 }')).toEqual({
      ok: true,
      value: { id: 'p1', likes: 128 },
    });
    const bad = parseControlInput(json, '{ "id": ');
    expect(bad.ok).toBe(false);
    expect(bad.ok === false && bad.error).toMatch(/^Invalid JSON/);
  });

  it('checks the expected shape', () => {
    expect(parseControlInput(array, '{"a":1}').ok).toBe(false);
    expect(parseControlInput(array, '[1,2]').ok).toBe(true);
    expect(parseControlInput(json, '[1]').ok).toBe(false);
    expect(parseControlInput(json, '   ').ok).toBe(false);
  });

  it('rejects values the canvas would refuse', () => {
    expect(parseControlInput(json, '{"__proto__": {"x": 1}}').ok).toBe(false);
  });

  it('validates numbers and selects, passes strings through', () => {
    const number = controlFor(prop('n', 'number'));
    expect(parseControlInput(number, ' 12.5 ')).toEqual({ ok: true, value: 12.5 });
    expect(parseControlInput(number, 'abc').ok).toBe(false);
    expect(parseControlInput(number, '').ok).toBe(false);
    const select = controlFor(prop('cols', '1 | 2'));
    expect(parseControlInput(select, '2')).toEqual({ ok: true, value: 2 });
    expect(parseControlInput(select, '9').ok).toBe(false);
    expect(parseControlInput(controlFor(prop('s', 'string')), '')).toEqual({ ok: true, value: '' });
  });
});

describe('effectiveValue precedence: defaults < fixtures < overrides', () => {
  const spec = controlFor(prop('label', 'string', { defaultValue: "'Default'" }));
  const fixtures = { label: { value: 'Fixture' } };
  const placeholders = { label: 'Label' };

  it('walks the layers from the top', () => {
    expect(effectiveValue(spec, { label: 'Mine' }, fixtures, placeholders)).toEqual({
      source: 'override',
      value: 'Mine',
    });
    expect(effectiveValue(spec, {}, fixtures, placeholders)).toEqual({
      source: 'fixture',
      value: 'Fixture',
    });
    expect(effectiveValue(spec, {}, {}, placeholders)).toEqual({
      source: 'placeholder',
      value: 'Label',
    });
    expect(effectiveValue(spec, {}, {}, {})).toEqual({ source: 'default', value: 'Default' });
    expect(effectiveValue(controlFor(prop('x', 'string')), {}, {}, {}).source).toBe('none');
  });

  it('names a module fixture without guessing its value', () => {
    const result = effectiveValue(spec, {}, { label: { module: './data', export: 'sample' } }, {});
    expect(result).toEqual({ source: 'fixture', value: undefined, fixtureRef: './data#sample' });
  });

  it('counts an override of false or empty string as an override', () => {
    expect(effectiveValue(spec, { label: '' }, fixtures, placeholders).source).toBe('override');
  });
});

describe('effectiveValue with story args: fixtures < story args < overrides', () => {
  const spec = controlFor(prop('label', 'string'));
  const fixtures = { label: { value: 'Fixture' } };
  const story = { label: 'Story' };

  it('puts story args above fixtures and below overrides', () => {
    expect(effectiveValue(spec, {}, fixtures, {}, story)).toEqual({
      source: 'story',
      value: 'Story',
    });
    expect(effectiveValue(spec, { label: 'Mine' }, fixtures, {}, story).source).toBe('override');
    expect(effectiveValue(spec, {}, fixtures, {}, {}).source).toBe('fixture');
  });

  it('leaves other props with the story value when one is overridden', () => {
    const other = controlFor(prop('size', 'string'));
    expect(effectiveValue(other, {}, {}, {}, { size: 'lg', label: 'Story' }).value).toBe('lg');
    expect(effectiveValue(spec, { label: 'Mine' }, {}, {}, { label: 'Story' }).value).toBe('Mine');
  });
});

describe('overrides store', () => {
  it('sets, resets one prop, resets all, and drops empty components', () => {
    let all = withOverride({}, 'a', 'x', 1);
    all = withOverride(all, 'a', 'y', functionMarker());
    all = withOverride(all, 'b', 'z', true);
    expect(Object.keys(all.a ?? {})).toEqual(['x', 'y']);
    all = withoutOverride(all, 'a', 'x');
    expect(all.a).toEqual({ y: { $snoopFn: true } });
    all = withoutOverride(all, 'a', 'y');
    expect(all).toEqual({ b: { z: true } });
    expect(withOverrides(all, 'b', {})).toEqual({});
  });

  it('words the summary and builds a protocol message', () => {
    expect(overrideSummary(0)).toBe('0 preview overrides · Source unchanged');
    expect(overrideSummary(1)).toBe('1 preview override · Source unchanged');
    expect(overrideSummary(2)).toBe('2 preview overrides · Source unchanged');
    expect(propsMessage('c', { a: 1 })).toEqual({
      source: 'snoop-dashboard',
      type: 'props',
      component: 'c',
      props: { a: 1 },
    });
  });

  it('keeps the last 20 calls per component', () => {
    let log: Record<string, readonly { prop: string; args: unknown[] }[]> = {};
    for (let index = 0; index < 25; index++) {
      log = appendCall(log, 'c', { prop: 'onOpen', args: [index] });
    }
    expect(log.c).toHaveLength(20);
    expect(formatCall(log.c?.[19] ?? { prop: '', args: [] })).toBe('onOpen(24)');
  });
});

describe('variantGroups', () => {
  const button = [
    prop('variant', "'primary' | 'secondary' | 'ghost'", { defaultValue: "'primary'" }),
    prop('size', "'sm' | 'md'", { defaultValue: "'md'" }),
    prop('label', 'string'),
  ];

  it('extracts groups from literal unions and marks the default and active option', () => {
    const groups = variantGroups(button, [], { variant: 'ghost' });
    expect(groups.map((group) => [group.prop, group.confidence])).toEqual([
      ['variant', 'EXTRACTED'],
      ['size', 'EXTRACTED'],
    ]);
    const variant = groups[0]?.options ?? [];
    expect(variant.find((option) => option.isDefault)?.value).toBe('primary');
    expect(variant.find((option) => option.active)?.value).toBe('ghost');
    // With no current value, the default is active.
    expect(variantGroups(button, [], {})[1]?.options.find((o) => o.active)?.value).toBe('md');
  });

  it('infers groups from class prefixes that name an untyped or string prop', () => {
    const props = [
      prop('variant', 'string'),
      prop('theme', undefined, { defaultValue: "'light'" }),
    ];
    const groups = variantGroups(props, ['btn', 'variant-danger', 'theme-dark', 'size-4'], {});
    expect(groups.map((group) => [group.prop, group.confidence])).toEqual([
      ['theme', 'INFERRED'],
      ['variant', 'INFERRED'],
    ]);
    expect(groups[1]?.options.map((option) => option.value)).toEqual(['danger']);
  });

  it('does not infer a group for a prop that does not exist or is already extracted', () => {
    expect(variantGroups([prop('label', 'string')], ['variant-primary'], {})).toEqual([]);
    const groups = variantGroups(button, ['variant-primary', 'size-lg'], {});
    expect(groups.every((group) => group.confidence === 'EXTRACTED')).toBe(true);
  });

  it('skips unions with a single member or too many', () => {
    expect(variantGroups([prop('only', "'a'")], [], {})).toEqual([]);
    const many = Array.from({ length: 9 }, (_, index) => `'v${index}'`).join(' | ');
    expect(variantGroups([prop('big', many)], [], {})).toEqual([]);
  });
});

describe('oversized overrides', () => {
  const big = 'x'.repeat(200_001);

  it('rejects string and node text over the cap', () => {
    for (const kind of ['string', 'node'] as const) {
      const spec = { name: 'a', type: 'string', required: false, defaultValue: undefined, kind };
      expect(parseControlInput(spec, big)).toEqual({
        ok: false,
        error: 'This value is too large.',
      });
      expect(parseControlInput(spec, 'ok')).toEqual({ ok: true, value: 'ok' });
    }
  });

  it('sends the valid subset and names what it left out', () => {
    const half = 'y'.repeat(120_000);
    const { props, rejected } = deliverableOverrides('c', {
      small: 1,
      first: half,
      second: half,
      'bad name': 2,
    });
    expect(Object.keys(props)).toEqual(['small', 'first']);
    expect(rejected).toEqual({
      second: 'not sent to the canvas: too large',
      'bad name': 'not sent to the canvas: invalid',
    });
  });

  it('delivers everything when all overrides are valid', () => {
    expect(deliverableOverrides('c', { a: 1, b: 'x' })).toEqual({
      props: { a: 1, b: 'x' },
      rejected: {},
    });
  });
});

describe('boundCallArgs', () => {
  it('truncates long strings, deep values and extra arguments', () => {
    const args = boundCallArgs([
      'z'.repeat(100_000),
      { nested: { a: { b: { c: { d: 1 } } } }, long: 'q'.repeat(5000) },
      ...Array.from({ length: 20 }, (_, i) => i),
    ]);
    expect(args).toHaveLength(10);
    expect((args[0] as string).length).toBe(201);
    expect(JSON.stringify(args).length).toBeLessThan(2000);
  });
});
