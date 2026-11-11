import { describe, expect, it } from 'vitest';
import { snoop } from '../../src/plugin/vite.js';

describe('vite plugin skeleton', () => {
  it('is a dev-only plugin with the expected name', () => {
    const plugin = snoop();

    expect(plugin.name).toBe('snoop-ui');
    expect(plugin.apply).toBe('serve');
  });

  it('accepts dashboard overrides', () => {
    const plugin = snoop({ basePath: '/__inspect', appUrl: '/app' });

    expect(plugin.name).toBe('snoop-ui');
  });
});
