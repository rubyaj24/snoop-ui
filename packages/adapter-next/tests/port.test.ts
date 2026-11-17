import { describe, expect, it } from 'vitest';
import { resolveAppOrigins, resolveSnoopPort } from '../src/port.js';

describe('resolveSnoopPort', () => {
  it('defaults to 4123', () => {
    expect(resolveSnoopPort(undefined, {})).toBe(4123);
  });

  it('uses the option, then SNOOP_PORT', () => {
    expect(resolveSnoopPort(5000, { SNOOP_PORT: '6000' })).toBe(5000);
    expect(resolveSnoopPort(undefined, { SNOOP_PORT: '6000' })).toBe(6000);
  });

  it.each([0, 70000, 1.5, 'abc', -1])('rejects %s', (value) => {
    expect(() => resolveSnoopPort(value, {})).toThrow(/invalid port/);
  });
});

describe('resolveAppOrigins', () => {
  it('allows localhost and 127.0.0.1 on port 3000 by default', () => {
    expect(resolveAppOrigins([], {})).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
  });

  it('follows PORT and appends extra origins', () => {
    expect(resolveAppOrigins(['http://app.test'], { PORT: '3100' })).toEqual([
      'http://localhost:3100',
      'http://127.0.0.1:3100',
      'http://app.test',
    ]);
  });
});
