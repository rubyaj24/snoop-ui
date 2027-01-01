import { describe, expect, it } from 'vitest';
import {
  keepOnly,
  noElementMessage,
  variantClasses,
  withPseudo,
} from '../../src/client/states-model.js';

describe('states panel model', () => {
  it('keeps a checked pseudo-state across repeated updates', () => {
    let forced = withPseudo({}, 'a.tsx:1:1', 'hover', true);
    forced = withPseudo(forced, 'a.tsx:1:1', 'focus-visible', true);
    // The agent re-sends elements after a toggle; nothing resets the model.
    expect(forced['a.tsx:1:1']).toEqual(['hover', 'focus-visible']);
    expect(withPseudo(forced, 'a.tsx:1:1', 'hover', false)['a.tsx:1:1']).toEqual(['focus-visible']);
  });

  it('removes the entry when the last state is switched off', () => {
    const forced = withPseudo(withPseudo({}, 'a', 'hover', true), 'a', 'hover', false);
    expect(forced).toEqual({});
  });

  it('keeps only the selected element, as the agent does', () => {
    const forced = withPseudo(withPseudo({}, 'a', 'hover', true), 'b', 'active', true);
    expect(keepOnly(forced, 'b')).toEqual({ b: ['active'] });
    expect(keepOnly(forced, 'c')).toEqual({});
    expect(keepOnly(forced, undefined)).toEqual({});
  });

  it('detects variant classes from the element classes', () => {
    expect(
      variantClasses([
        'btn',
        'btn-primary',
        'variant-primary',
        'size-md',
        'size-4',
        'color-red',
        'px-3',
      ]),
    ).toEqual(['variant-primary', 'size-md']);
    expect(variantClasses(['btn', 'p-4'])).toEqual([]);
  });
});

describe('noElementMessage', () => {
  it('asks for a selection only when no component is selected', () => {
    expect(noElementMessage(false)).toBe('Select a component to inspect its states and variants.');
    const waiting = noElementMessage(true);
    expect(waiting).toContain('rendered element');
    expect(waiting).not.toContain('Select a component');
  });
});
