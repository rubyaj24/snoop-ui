import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { isLoopbackHost } from '../setup/no-network.js';

describe('no outbound network in tests', () => {
  it('treats only loopback hosts as local', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      '127.1.2.3',
      '::1',
      '[::1]',
      '::ffff:127.0.0.1',
    ]) {
      expect(isLoopbackHost(host)).toBe(true);
    }
    for (const host of ['registry.npmjs.org', '8.8.8.8', '192.168.1.10', '::ffff:8.8.8.8']) {
      expect(isLoopbackHost(host)).toBe(false);
    }
  });

  it('blocks a connection to a public host before any packet is sent', () => {
    expect(() => net.connect({ host: 'registry.npmjs.org', port: 443 })).toThrow(
      /Blocked an outbound connection to registry\.npmjs\.org/,
    );
    expect(() => net.connect(443, '8.8.8.8')).toThrow(/Blocked an outbound connection/);
  });

  it('still allows loopback servers', async () => {
    const server = net.createServer((socket) => socket.end());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as net.AddressInfo;
    await new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host: '127.0.0.1', port }, () => {
        socket.destroy();
        resolve();
      });
      socket.on('error', reject);
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
