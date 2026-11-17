import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveAgentEndpoints } from '../src/agent-url.js';

describe('resolveAgentEndpoints', () => {
  it('uses the default port without a script URL', () => {
    expect(resolveAgentEndpoints()).toEqual({
      origin: 'http://127.0.0.1:4123',
      session: 'http://127.0.0.1:4123/__snoop/session',
      ws: 'ws://127.0.0.1:4123/__snoop/ws',
    });
  });

  it('takes the port from the agent script URL', () => {
    expect(resolveAgentEndpoints('http://127.0.0.1:5555/__snoop/agent.js').ws).toBe(
      'ws://127.0.0.1:5555/__snoop/ws',
    );
  });

  it('ignores a relative or malformed script URL', () => {
    expect(resolveAgentEndpoints('/__snoop/agent.js').origin).toBe('http://127.0.0.1:4123');
    expect(resolveAgentEndpoints('not a url').origin).toBe('http://127.0.0.1:4123');
  });
});

describe('agent entry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('fetches the session and opens the WebSocket on absolute 127.0.0.1 URLs', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ token: 'tok' }) }),
    );
    const sockets: string[] = [];
    class FakeWebSocket {
      static OPEN = 1;
      readyState = 0;
      constructor(url: URL | string) {
        sockets.push(String(url));
      }
      addEventListener(): void {}
      send(): void {}
    }
    const win = {
      addEventListener: vi.fn(),
      setTimeout: vi.fn(),
      location: { href: 'http://localhost:3000/' },
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { currentScript: null, documentElement: {} });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('WebSocket', FakeWebSocket);

    await import('../src/agent-entry.js');
    await vi.waitFor(() => expect(sockets).toHaveLength(1));

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:4123/__snoop/session',
      expect.objectContaining({ mode: 'cors' }),
    );
    expect(sockets[0]).toBe('ws://127.0.0.1:4123/__snoop/ws?token=tok&role=agent');
  });
});
