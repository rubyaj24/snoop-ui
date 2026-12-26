import { describe, expect, it } from 'vitest';
import { collectAliases } from '../src/aliases';

describe('collectAliases', () => {
  it('keeps string finds with absolute targets from an object', () => {
    expect(collectAliases({ '@': '/abs/src', '~rel': './src' })).toEqual({ '@': '/abs/src' });
  });

  it('reads the array form and skips RegExp finds', () => {
    expect(
      collectAliases([
        { find: '@ui', replacement: '/abs/ui' },
        { find: /^~/, replacement: '/abs/x' },
        { find: '#', replacement: 'relative' },
      ]),
    ).toEqual({ '@ui': '/abs/ui' });
  });

  it('returns nothing for missing or odd input', () => {
    expect(collectAliases(undefined)).toEqual({});
    expect(collectAliases('nope')).toEqual({});
  });
});
