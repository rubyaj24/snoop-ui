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

  it('takes the port from an absolute agent script URL', () => {
    expect(resolveAgentEndpoints('http://127.0.0.1:5555/__snoop/agent.js')).toEqual({
      origin: 'http://127.0.0.1:5555',
      session: 'http://127.0.0.1:5555/__snoop/session',
      ws: 'ws://127.0.0.1:5555/__snoop/ws',
    });
  });

  it('keeps an absolute tag on the default port unchanged', () => {
    expect(resolveAgentEndpoints('http://127.0.0.1:4123/__snoop/agent.js').session).toBe(
      'http://127.0.0.1:4123/__snoop/session',
    );
  });

  it('stays on the app origin for a same-origin script URL', () => {
    expect(resolveAgentEndpoints('http://localhost:3000/__snoop/agent.js')).toEqual({
      origin: 'http://localhost:3000',
      session: 'http://localhost:3000/__snoop/session',
      ws: 'ws://localhost:3000/__snoop/ws',
    });
    expect(resolveAgentEndpoints('https://app.test/__snoop/agent.js').ws).toBe(
      'wss://app.test/__snoop/ws',
    );
  });

  it('falls back to the default for a relative, malformed, or non-http script URL', () => {
    expect(resolveAgentEndpoints('/__snoop/agent.js').origin).toBe('http://127.0.0.1:4123');
    expect(resolveAgentEndpoints('not a url').origin).toBe('http://127.0.0.1:4123');
    expect(resolveAgentEndpoints('file:///tmp/agent.js').origin).toBe('http://127.0.0.1:4123');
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
