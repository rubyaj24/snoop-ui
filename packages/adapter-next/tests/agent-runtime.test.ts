import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  collectMeasuredElements: vi.fn(() => [
    {
      src: 'src/App.tsx:12:4',
      tag: 'button',
      rect: {
        x: 10,
        y: 20,
        width: 40,
        height: 20,
        top: 20,
        left: 10,
        right: 50,
        bottom: 40,
      },
    },
  ]),
  describeElement: vi.fn(() => ({ detail: true })),
  findSourceElement: vi.fn((target: unknown) => target),
  createOverlay: vi.fn(() => ({
    showSelected: vi.fn(),
    showHover: vi.fn(),
    setIsolated: vi.fn(),
  })),
}));

vi.mock('@snoopui/core/runtime/measure.js', () => ({
  collectMeasuredElements: mocks.collectMeasuredElements,
  describeElement: mocks.describeElement,
  findSourceElement: mocks.findSourceElement,
}));

vi.mock('@snoopui/core/runtime/overlay.js', () => ({
  createOverlay: mocks.createOverlay,
}));

interface FakeSocket {
  handlers: Map<string, Array<(event: unknown) => void>>;
  sent: unknown[];
  readyState: number;
  emit(type: string, event: unknown): void;
}

const sockets: FakeSocket[] = [];

class FakeWebSocket {
  static OPEN = 1;
  handlers = new Map<string, Array<(event: unknown) => void>>();
  sent: unknown[] = [];
  readyState = FakeWebSocket.OPEN;

  constructor() {
    sockets.push(this as unknown as FakeSocket);
  }

  addEventListener(type: string, handler: (event: unknown) => void): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  send(payload: string): void {
    this.sent.push(JSON.parse(payload) as unknown);
  }

  emit(type: string, event: unknown): void {
    for (const handler of this.handlers.get(type) ?? []) {
      handler(event);
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  sockets.length = 0;
  vi.clearAllMocks();
});

describe('Next agent dashboard bridge', () => {
  it('handles dashboard messages and ignores malformed payloads', async () => {
    const documentHandlers = new Map<string, Array<(event: unknown) => void>>();
    const sourceElement = {
      getAttribute: vi.fn((name: string) =>
        name === 'data-snoop-src' ? 'src/App.tsx:12:4' : null,
      ),
      scrollIntoView: vi.fn(),
      getBoundingClientRect: vi.fn(() => ({
        x: 10,
        y: 20,
        width: 40,
        height: 20,
        top: 20,
        left: 10,
        right: 50,
        bottom: 40,
      })),
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ token: 'tok' }) })),
    );
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    vi.stubGlobal('document', {
      currentScript: null,
      documentElement: {},
      addEventListener(type: string, handler: (event: unknown) => void) {
        const list = documentHandlers.get(type) ?? [];
        list.push(handler);
        documentHandlers.set(type, list);
      },
      removeEventListener(type: string, handler: (event: unknown) => void) {
        documentHandlers.set(
          type,
          (documentHandlers.get(type) ?? []).filter((item) => item !== handler),
        );
      },
      querySelectorAll: vi.fn(() => [sourceElement]),
    });
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setTimeout: vi.fn(() => 1),
      clearTimeout: vi.fn(),
      requestAnimationFrame: vi.fn((callback: () => void) => {
        callback();
        return 1;
      }),
      matchMedia: vi.fn(() => ({ matches: false })),
      location: { href: 'http://localhost:3000/' },
    });

    await import('../src/agent-entry.js');
    await vi.waitFor(() => expect(sockets).toHaveLength(1));

    const socket = sockets[0]!;
    socket.emit('open', {});
    // Outside a dashboard preview the window has no frame name, so the agent
    // reports frame null and the dashboard will not mistake it for its preview.
    expect(socket.sent).toEqual([{ type: 'relay', payload: { kind: 'ready', frame: null } }]);

    const relay = (payload: unknown) =>
      socket.emit('message', { data: JSON.stringify({ type: 'relay', payload }) });

    // Commands addressed to a dashboard's preview frame are ignored here, so a
    // dashboard's Inspect never takes over clicks in this tab.
    relay({ kind: 'inspect', enabled: true, frame: 'dashboard-preview' });
    expect(documentHandlers.get('click')?.length ?? 0).toBe(0);

    relay({ kind: 'measure', enabled: true });
    expect(
      socket.sent.some(
        (message) => (message as { payload: { kind: string } }).payload.kind === 'elements',
      ),
    ).toBe(true);

    relay({ kind: 'select', srcs: ['src/App.tsx:12:4'], reveal: true });
    relay({ kind: 'sync' });
    expect(
      socket.sent.some(
        (message) => (message as { payload: { kind: string } }).payload.kind === 'detail',
      ),
    ).toBe(true);

    relay({ kind: 'isolate', enabled: true });
    relay({ kind: 'inspect', enabled: true });

    const clickHandler = documentHandlers.get('click')?.[0];
    expect(clickHandler).toBeDefined();
    const event = {
      target: sourceElement,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    clickHandler?.(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(
      socket.sent.some(
        (message) => (message as { payload: { kind: string } }).payload.kind === 'click',
      ),
    ).toBe(true);

    const sentBeforeInvalid = socket.sent.length;
    relay({ kind: 'measure' });
    socket.emit('message', { data: 'not json' });
    expect(socket.sent).toHaveLength(sentBeforeInvalid);

    const overlay = mocks.createOverlay.mock.results[0]?.value as {
      showSelected: ReturnType<typeof vi.fn>;
      showHover: ReturnType<typeof vi.fn>;
      setIsolated: ReturnType<typeof vi.fn>;
    };
    expect(overlay.showSelected).toHaveBeenCalled();
    expect(overlay.setIsolated).toHaveBeenCalledWith(true);
  });
});
