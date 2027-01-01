import { describe, expect, it } from 'vitest';
import type { Prop } from '@snoopui/core/schema/manifest.js';
import {
  checkedStates,
  compareTiles,
  orderStates,
  stateRank,
  detectStates,
  ERROR_MESSAGE,
  toggleChecked,
} from '../../src/client/states-detect.js';

const prop = (name: string, type?: string, extra: Partial<Prop> = {}): Prop => ({
  name,
  required: false,
  ...(type === undefined ? {} : { type }),
  ...extra,
});

describe('detectStates', () => {
  it('extracts boolean state props with the override that reproduces them', () => {
    const { states } = detectStates([
      prop('isLoading', 'boolean'),
      prop('disabled', 'boolean'),
      prop('checked', 'boolean'),
    ]);
    expect(states.map((s) => [s.id, s.source, s.props])).toEqual([
      ['loading', 'EXTRACTED', { isLoading: true }],
      ['disabled', 'EXTRACTED', { disabled: true }],
      ['checked', 'EXTRACTED', { checked: true }],
    ]);
  });

  it('extracts a string error prop and a hasError flag', () => {
    expect(detectStates([prop('error', 'string | null')]).states[0]).toMatchObject({
      id: 'error',
      source: 'EXTRACTED',
      props: { error: ERROR_MESSAGE },
    });
    expect(detectStates([prop('hasError', 'boolean')]).states[0]?.props).toEqual({
      hasError: true,
    });
  });

  it('extracts every non-default member of a status union', () => {
    const { states } = detectStates([
      prop('status', "'idle' | 'loading' | 'error'", { defaultValue: "'idle'" }),
    ]);
    expect(states.map((s) => [s.id, s.source, s.props])).toEqual([
      ['status:loading', 'EXTRACTED', { status: 'loading' }],
      ['status:error', 'EXTRACTED', { status: 'error' }],
    ]);
  });

  it('infers empty from an array prop, and from an untyped flag with a boolean default', () => {
    expect(detectStates([prop('posts', 'Post[]')]).states).toMatchObject([
      { id: 'empty:posts', label: 'Empty (posts)', source: 'INFERRED', props: { posts: [] } },
    ]);
    expect(
      detectStates([prop('busy', undefined, { defaultValue: 'false' })]).states[0],
    ).toMatchObject({ id: 'loading', source: 'INFERRED', props: { busy: true } });
  });

  it('gives every array prop its own Empty state', () => {
    const { states } = detectStates([prop('items', 'string[]'), prop('rows', 'Row[]')]);
    expect(states.map((s) => [s.id, s.label, s.props])).toEqual([
      ['empty:items', 'Empty (items)', { items: [] }],
      ['empty:rows', 'Empty (rows)', { rows: [] }],
    ]);
  });

  it('labels open, active, checked and selected separately', () => {
    const { states } = detectStates([
      prop('open', 'boolean'),
      prop('isActive', 'boolean'),
      prop('checked', 'boolean'),
      prop('selected', 'boolean'),
    ]);
    expect(states.map((s) => [s.id, s.label])).toEqual([
      ['open', 'Open'],
      ['active', 'Active'],
      ['checked', 'Checked'],
      ['selected', 'Selected'],
    ]);
  });

  it('infers untyped and any flags, and words the unreproducible case cleanly', () => {
    for (const type of [undefined, 'any', 'unknown']) {
      const out = detectStates([prop('loading', type)]);
      expect(out.states).toMatchObject([
        { id: 'loading', source: 'INFERRED', props: { loading: true } },
      ]);
      expect(out.unreproducible).toEqual([]);
    }
    const untypedError = detectStates([prop('error')]).unreproducible[0]?.reason;
    expect(untypedError).toBe('`error` has no type, so Snoop cannot set it to a state value.');
    const typed = detectStates([prop('disabled', 'null')]).unreproducible[0]?.reason;
    expect(typed).toBe('`disabled` is typed null, which Snoop cannot set to a state value.');
  });

  it('does not treat children or unrelated props as states', () => {
    expect(
      detectStates([
        prop('children', 'ReactNode[]'),
        prop('title', 'string'),
        prop('size', "'sm'|'lg'"),
      ]).states,
    ).toEqual([]);
  });

  it('lists states it cannot reproduce, with a reason', () => {
    const { states, unreproducible } = detectStates(
      [prop('error', 'Error'), prop('data', 'Promise<Post[]>')],
      [{ symbol: 'useQuery' }, { symbol: 'useTheme' }],
    );
    expect(states).toEqual([]);
    expect(unreproducible.map((u) => u.id)).toEqual(['error:error', 'async:data', 'data:useQuery']);
    expect(unreproducible.every((u) => u.reason.length > 0)).toBe(true);
  });

  it('is deterministic', () => {
    const props = [prop('loading', 'boolean'), prop('items', 'string[]')];
    expect(detectStates(props)).toEqual(detectStates(props));
  });
});

describe('compare selection', () => {
  const detected = detectStates([
    prop('a', 'boolean'),
    prop('loading', 'boolean'),
    prop('disabled', 'boolean'),
    prop('error', 'string'),
    prop('empty', 'boolean'),
    prop('selected', 'boolean'),
  ]).states;

  it('defaults to the first four and never exceeds four', () => {
    expect(checkedStates(detected, undefined).map((s) => s.id)).toEqual([
      'loading',
      'error',
      'empty',
      'disabled',
    ]);
    expect(toggleChecked(detected, undefined, 'selected')).toHaveLength(4);
  });

  it('toggles a checked state off and on', () => {
    const off = toggleChecked(detected, undefined, 'loading');
    expect(off).toEqual(['error', 'empty', 'disabled']);
    expect(toggleChecked(detected, off, 'selected')).toEqual([
      'error',
      'empty',
      'disabled',
      'selected',
    ]);
  });
});

describe('state order and compare tiles', () => {
  it('lists Loading, Error, Empty, Disabled first, then the rest', () => {
    const { states } = detectStates([
      prop('disabled', 'boolean'),
      prop('isOpen', 'boolean'),
      prop('items', 'string[]'),
      prop('error', 'string'),
      prop('loading', 'boolean'),
    ]);
    expect(states.map((state) => state.id)).toEqual([
      'loading',
      'error',
      'empty:items',
      'disabled',
      'open',
    ]);
  });

  it('ranks unknown ids after the leading four and keeps detection order', () => {
    expect(stateRank('loading')).toBe(0);
    expect(stateRank('empty:items')).toBe(2);
    expect(orderStates([{ id: 'b' }, { id: 'a' }, { id: 'loading' }]).map((s) => s.id)).toEqual([
      'loading',
      'b',
      'a',
    ]);
  });

  it('builds one tile per checked state with no forced Default tile', () => {
    const { states } = detectStates([
      prop('loading', 'boolean'),
      prop('error', 'string'),
      prop('empty', 'boolean'),
      prop('disabled', 'boolean'),
      prop('selected', 'boolean'),
    ]);
    const tiles = compareTiles(checkedStates(states, undefined), { title: 'Hi' });
    expect(tiles.map((tile) => tile.id)).toEqual(['loading', 'error', 'empty', 'disabled']);
    expect(tiles[0]?.props).toEqual({ title: 'Hi', loading: true });
    expect(compareTiles([], {})).toEqual([]);
  });
});
