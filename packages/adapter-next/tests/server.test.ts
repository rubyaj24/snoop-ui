import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startSnoopServer, stopSnoopServer } from '../src/index.js';

const options = { basePath: '/ui', appUrl: '/', cache: false, runtime: true };
const blockers: Server[] = [];

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

afterEach(async () => {
  await stopSnoopServer();
  await Promise.all(
    blockers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
  );
});

describe('startSnoopServer', () => {
  it('listens on 127.0.0.1 at the configured port and serves the session', async () => {
    const port = await freePort();
    expect(await startSnoopServer({ ...options, port })).toBe(port);

    const response = await fetch(`http://127.0.0.1:${port}/__snoop/session`, {
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    expect(await response.json()).toMatchObject({ token: expect.any(String) });
  });

  it('does not allow an unlisted origin', async () => {
    const port = await freePort();
    await startSnoopServer({ ...options, port });

    const response = await fetch(`http://127.0.0.1:${port}/__snoop/session`, {
      headers: { Origin: 'http://evil.example' },
    });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('rejects with a clear error when the port is taken, with no fallback', async () => {
    const blocker = createServer();
    blockers.push(blocker);
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const { port } = blocker.address() as AddressInfo;

    const failure = startSnoopServer({ ...options, port });
    await expect(failure).rejects.toThrow(new RegExp(`port ${port}.*already in use`));
    await expect(failure).rejects.toThrow(/SNOOP_PORT/);
  });
});
