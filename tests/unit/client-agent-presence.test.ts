import { describe, expect, it } from 'vitest';
import { nextAgentConnected } from '../../src/client/status.js';

describe('nextAgentConnected', () => {
  it('connects only on the preview ready, not on any agent presence', () => {
    expect(nextAgentConnected(false, { kind: 'presence', connected: true })).toBe(false);
    expect(nextAgentConnected(false, { kind: 'ready' })).toBe(true);
  });

  it('disconnects on a presence disconnect', () => {
    expect(nextAgentConnected(true, { kind: 'presence', connected: false })).toBe(false);
  });

  it('ignores other messages', () => {
    expect(nextAgentConnected(true, { kind: 'elements' })).toBe(true);
    expect(nextAgentConnected(false, { kind: 'detail' })).toBe(false);
  });
});
