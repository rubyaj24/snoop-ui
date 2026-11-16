import { describe, expect, it } from 'vitest';
import * as adapter from '../src/index.js';

describe('adapter-next exports', () => {
  it('exports withSnoop as default and named', () => {
    expect(typeof adapter.withSnoop).toBe('function');
    expect(adapter.default).toBe(adapter.withSnoop);
  });
  it('exports register', () => {
    expect(typeof adapter.register).toBe('function');
  });
});
