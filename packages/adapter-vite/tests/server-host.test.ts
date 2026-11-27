import type { ViteDevServer } from 'vite';
import { describe, expect, it } from 'vitest';
import { resolveServerHost } from '../src/vite';

function serverWith(host: string | boolean | undefined, port?: number): ViteDevServer {
  return { config: { server: { host, port } } } as unknown as ViteDevServer;
}

describe('resolveServerHost', () => {
  it('uses the Vite default binding when no host is configured', () => {
    expect(resolveServerHost(serverWith(undefined))).toBe('127.0.0.1:5173');
  });

  it('uses the configured port', () => {
    expect(resolveServerHost(serverWith(undefined, 44138))).toBe('127.0.0.1:44138');
  });

  it('keeps an explicit loopback host', () => {
    expect(resolveServerHost(serverWith('localhost', 44138))).toBe('localhost:44138');
  });

  it('maps wildcard hosts to loopback', () => {
    expect(resolveServerHost(serverWith('0.0.0.0', 44138))).toBe('127.0.0.1:44138');
    expect(resolveServerHost(serverWith(true, 44138))).toBe('127.0.0.1:44138');
  });

  it('brackets IPv6 hosts', () => {
    expect(resolveServerHost(serverWith('::1', 44138))).toBe('[::1]:44138');
  });
});
