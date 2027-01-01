import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { WebSocket } from 'ws';
import { buildContainmentIndex } from '../../src/scanner/containment.js';
import type { Manifest } from '../../src/schema/manifest.js';
import type { StyleIndex } from '../../src/schema/styles.js';
import type { ElementDetail, MeasuredElement } from '../../src/runtime/protocol.js';
import { createStyleIndexer } from '../../src/styles/provenance.js';
import { findBrowser, launchBrowser, type Browser, type Page } from './cdp.js';

const demoRoot = resolve(import.meta.dirname, '../../../../examples/demo-vite');
const rootDir = resolve(import.meta.dirname, '../../../../');
const builtPlugin = resolve(rootDir, 'packages/adapter-vite/dist/vite.js');
const builtAgent = resolve(rootDir, 'packages/runtime/dist/agent.js');

const browserBinary = await findBrowser();
const canRun = Boolean(browserBinary) && existsSync(builtPlugin) && existsSync(builtAgent);

// The parity gate is what proves that Snoop's numbers match the browser. In CI
// a missing browser is a failure, not a skip, so the gate cannot silently
// disappear.
if (process.env.CI && !canRun) {
  throw new Error(
    'The browser parity gate needs Chrome. Install Chrome or set SNOOP_CHROME, then run `pnpm build`.',
  );
}

interface BridgeMessage {
  type?: string;
  payload?: {
    kind?: string;
    elements?: MeasuredElement[];
    detail?: ElementDetail;
    src?: string;
  };
}

interface BrowserElement {
  src: string;
  tag: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

const COLLECT_ELEMENTS = `(() => {
  return [...document.querySelectorAll('[data-snoop-src]')].map((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const visible =
      rect.width > 0 &&
      rect.height > 0 &&
      style.getPropertyValue('display') !== 'none' &&
      style.getPropertyValue('visibility') !== 'hidden' &&
      style.getPropertyValue('visibility') !== 'collapse' &&
      style.getPropertyValue('opacity') !== '0';

    return {
      src: element.getAttribute('data-snoop-src'),
      tag: element.tagName.toLowerCase(),
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      visible,
    };
  });
})()`;

describe.skipIf(!canRun)('runtime agent parity', () => {
  let viteServer: ViteDevServer;
  let browser: Browser;
  let page: Page;
  let socket: WebSocket;
  let base: string;
  const inbox = createInbox();

  const TEST_PORT = 5173;

  beforeAll(async () => {
    viteServer = await createServer({
      root: demoRoot,
      configFile: join(demoRoot, 'vite.config.ts'),
      logLevel: 'info',
      server: { host: '127.0.0.1', port: TEST_PORT },
    });

    await viteServer.listen();

    const address = viteServer.httpServer?.address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;

    const session = (await (await fetch(`${base}/__snoop/session`)).json()) as {
      token: string;
    };

    socket = new WebSocket(
      `${base.replace('http', 'ws')}/__snoop/ws?token=${session.token}&role=dashboard`,
    );
    socket.on('message', (data) => {
      inbox.push(JSON.parse(String(data)) as BridgeMessage);
    });

    await new Promise<void>((resolveOpen, rejectOpen) => {
      socket.once('open', () => resolveOpen());
      socket.once('error', rejectOpen);
    });

    browser = await launchBrowser(browserBinary as string);
    page = await browser.newPage(`${base}/`);

    await waitFor(async () => {
      const count = await page.evaluate<number>(
        `document.querySelectorAll('[data-snoop-src]').length`,
      );
      return count > 0;
    });

    // The demo stylesheet is injected by Vite after the first render, so the
    // layout moves once before it settles. Wait for a stable layout before
    // comparing measurements.
    await waitForStableLayout(page);

    // Vite's dependency optimizer can still be finishing after the first page
    // settles. If it re-optimizes while a later test has a page open, Vite
    // reloads that page and wipes anything the test installed. Let the
    // optimizer and the module graph go idle before any test runs.
    await viteServer.waitForRequestsIdle();
  }, 90_000);

  afterAll(async () => {
    socket?.close();
    await page?.close();
    await browser?.close();
    await viteServer?.close();
  });

  it('connects the runtime agent to the bridge', async () => {
    const presence = await inbox.next((message) => message.payload?.kind === 'presence');

    expect(presence.payload).toEqual({ kind: 'presence', connected: true });
  });

  it('measures the same geometry as the browser', async () => {
    socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'measure', enabled: true } }));

    const message = await inbox.next((entry) => entry.payload?.kind === 'elements');
    const measured = message.payload?.elements ?? [];
    const truth = await page.evaluate<BrowserElement[]>(COLLECT_ELEMENTS);
    const rendered = truth.filter((element) => element.visible);

    expect(measured.length).toBeGreaterThan(0);
    expect(measured).toHaveLength(rendered.length);

    // The same source location can render more than one element, so every
    // measurement has to match a distinct element in the page.
    const unmatched = [...rendered];

    for (const element of measured) {
      const index = unmatched.findIndex(
        (candidate) =>
          candidate.src === element.src &&
          Math.abs(candidate.x - element.rect.x) <= 1 &&
          Math.abs(candidate.y - element.rect.y) <= 1 &&
          Math.abs(candidate.width - element.rect.width) <= 1 &&
          Math.abs(candidate.height - element.rect.height) <= 1,
      );

      expect(index, `The browser does not know ${element.src}`).toBeGreaterThanOrEqual(0);
      unmatched.splice(index, 1);

      expect(element.rect.width).toBeGreaterThan(0);
      expect(element.rect.height).toBeGreaterThan(0);
    }
  });

  it('maps a click in the app back to the component that renders it', async () => {
    socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'inspect', enabled: true } }));

    const target = await page.evaluate<BrowserElement | undefined>(`(() => {
      const elements = ${COLLECT_ELEMENTS};
      // Find a visible element that's not at (0,0) and has reasonable dimensions
      return elements.find((element) =>
        element.width > 40 &&
        element.height > 20 &&
        element.x > 0 &&
        element.y > 0 &&
        element.visible
      );
    })()`);

    expect(target).toBeDefined();

    await page.click(target!.x + target!.width / 2, target!.y + target!.height / 2);

    const message = await inbox.next((entry) => entry.payload?.kind === 'click', 30_000);
    const src = message.payload?.src;

    expect(typeof src).toBe('string');

    const manifest = (await (await fetch(`${base}/__snoop/manifest`)).json()) as Manifest;
    const containment = buildContainmentIndex(manifest);

    expect(containment.resolve(src as string)).toBeDefined();
  });

  it('reports the computed style of the selected element', async () => {
    const target = await page.evaluate<BrowserElement | undefined>(`(() => {
      const elements = ${COLLECT_ELEMENTS};
      return elements.find((element) => element.width > 40 && element.height > 20);
    })()`);

    socket.send(
      JSON.stringify({
        type: 'relay',
        payload: { kind: 'select', srcs: [target!.src] },
      }),
    );

    const message = await inbox.next((entry) => entry.payload?.kind === 'detail');
    const detail = message.payload?.detail;

    expect(detail?.src).toBe(target!.src);

    const computed = await page.evaluate<Record<string, string>>(`(() => {
      const element = [...document.querySelectorAll('[data-snoop-src]')].find(
        (candidate) => candidate.getAttribute('data-snoop-src') === ${JSON.stringify(target!.src)},
      );
      const style = getComputedStyle(element);
      return {
        display: style.getPropertyValue('display'),
        color: style.getPropertyValue('color'),
        'font-size': style.getPropertyValue('font-size'),
        width: style.getPropertyValue('width'),
        height: style.getPropertyValue('height'),
      };
    })()`);

    expect(detail?.style.display).toBe(computed.display);
    expect(detail?.style.color).toBe(computed.color);
    expect(detail?.style['font-size']).toBe(computed['font-size']);
    expect(detail?.style.width).toBe(computed.width);
    expect(detail?.style.height).toBe(computed.height);
  });

  it('answers a selection that has no rendered element with detail-missing', async () => {
    const missing = 'src/Nowhere.tsx:1:1';
    socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'select', srcs: [missing] } }));

    const message = await inbox.next(
      (entry) => entry.payload?.kind === 'detail-missing' && entry.payload.src === missing,
    );

    expect(message.payload?.src).toBe(missing);
  });

  it('selects the nth rendered instance of a repeated source', async () => {
    const group = await page.evaluate<BrowserElement[]>(`(() => {
      const elements = ${COLLECT_ELEMENTS}.filter((element) => element.visible);
      const counts = new Map();
      for (const element of elements) counts.set(element.src, (counts.get(element.src) ?? 0) + 1);
      const src = [...counts].find(([, count]) => count > 1)?.[0];
      return elements
        .filter((element) => element.src === src)
        .sort((a, b) => a.y - b.y || a.x - b.x);
    })()`);

    // The demo has to render at least one component more than once.
    expect(group.length).toBeGreaterThan(1);

    const nth = group.length - 1;
    socket.send(
      JSON.stringify({
        type: 'relay',
        payload: { kind: 'select', srcs: [group[0]!.src], nth },
      }),
    );

    const message = await inbox.next(
      (entry) => entry.payload?.kind === 'detail' && entry.payload.detail?.src === group[0]!.src,
    );
    const rect = message.payload?.detail?.rect;

    expect(Math.abs((rect?.y ?? -1) - group[nth]!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs((rect?.x ?? -1) - group[nth]!.x)).toBeLessThanOrEqual(1);
  });

  const INJECT_IMG = (src: string) => `(() => {
    const img = document.createElement('img');
    img.setAttribute('data-snoop-src', '${src}');
    img.setAttribute('src', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    img.style.cssText = 'display:block;width:40px;height:40px';
    document.body.appendChild(img);
  })()`;

  it('sends styles first, then a follow-up detail with axe violations', async () => {
    const src = 'src/AxeDelivery.tsx:1:1';
    await page.evaluate(INJECT_IMG(src));
    socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'select', srcs: [src] } }));

    const first = await inbox.next(
      (entry) => entry.payload?.kind === 'detail' && entry.payload.detail?.src === src,
    );
    expect(first.payload?.detail?.axeViolations).toBeUndefined();

    const followUp = await inbox.next(
      (entry) =>
        entry.payload?.kind === 'detail' &&
        entry.payload.detail?.src === src &&
        Boolean(entry.payload.detail.axeViolations),
      30_000,
    );
    expect(followUp.payload?.detail?.axeViolations?.map((v) => v.id)).toContain('image-alt');
  });

  it('remembers a failed axe-core load and still delivers detail', async () => {
    const src = 'src/AxeFailed.tsx:1:1';
    const other = await browser.newPage(`${base}/`);
    try {
      await waitFor(
        async () =>
          (await other.evaluate<number>(`document.querySelectorAll('[data-snoop-src]').length`)) >
          0,
      );
      await waitForStableLayout(other);

      // A late Vite reload would discard the patched fetch and the injected
      // element. Install both, then only continue once they survived a quiet
      // period; otherwise install them again on the reloaded document.
      const install = async (): Promise<boolean> => {
        await other.evaluate(`(() => {
          window.__axeFetches = 0;
          const original = window.fetch.bind(window);
          window.fetch = (input, init) => {
            if (String(input).includes('axe-core')) {
              window.__axeFetches += 1;
              return Promise.resolve(new Response('', { status: 404 }));
            }
            return original(input, init);
          };
          window.__axePatched = true;
        })()`);
        await other.evaluate(INJECT_IMG(src));
        await new Promise((done) => setTimeout(done, 750));
        return other.evaluate<boolean>(
          `window.__axePatched === true && Boolean(document.querySelector('[data-snoop-src="${src}"]'))`,
        );
      };

      let installed = false;
      for (let tries = 0; tries < 5 && !installed; tries += 1) {
        installed = await install();
      }
      expect(installed).toBe(true);

      for (let attempt = 0; attempt < 2; attempt += 1) {
        socket.send(JSON.stringify({ type: 'relay', payload: { kind: 'select', srcs: [src] } }));
        const message = await inbox.next(
          (entry) => entry.payload?.kind === 'detail' && entry.payload.detail?.src === src,
        );
        expect(message.payload?.detail?.src).toBe(src);
        await new Promise((done) => setTimeout(done, 300));
      }

      expect(await other.evaluate<number>('window.__axeFetches')).toBe(1);
    } finally {
      await other.close();
    }
  });

  it('resolves the selected element style to a source file', async () => {
    const target = await page.evaluate<BrowserElement | undefined>(`(() => {
      const elements = ${COLLECT_ELEMENTS};
      return elements.find((element) => element.tag === 'article');
    })()`);

    expect(target).toBeDefined();

    socket.send(
      JSON.stringify({
        type: 'relay',
        payload: { kind: 'select', srcs: [target!.src] },
      }),
    );

    const message = await inbox.next(
      (entry) => entry.payload?.kind === 'detail' && entry.payload.detail?.src === target!.src,
    );
    const detail = message.payload?.detail;

    expect(detail).toBeDefined();
    expect(detail?.matchedRules.length).toBeGreaterThan(0);
    expect(detail?.classes.some((className) => className.startsWith('_card_'))).toBe(true);

    const styles = (await (await fetch(`${base}/__snoop/styles`)).json()) as StyleIndex;
    expect(styles.rules.length).toBeGreaterThan(0);

    const provenance = createStyleIndexer(styles).resolve(detail!);
    expect(Object.keys(provenance).length).toBeGreaterThan(0);

    expect(provenance['border-radius']).toMatchObject({
      kind: 'css-module',
      file: 'src/components/Card.module.css',
      confidence: 'EXTRACTED',
    });
    expect(provenance['border-radius']?.line).toBeGreaterThan(0);
  });
});

interface Waiter {
  predicate?: (message: BridgeMessage) => boolean;
  resolve: (message: BridgeMessage) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function createInbox() {
  const queue: BridgeMessage[] = [];
  const waiters: Waiter[] = [];

  function push(message: BridgeMessage): void {
    for (const waiter of [...waiters]) {
      if (waiter.predicate && !waiter.predicate(message)) {
        continue;
      }

      waiters.splice(waiters.indexOf(waiter), 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return;
    }

    queue.push(message);
  }

  return {
    push,

    next(
      predicate?: (message: BridgeMessage) => boolean,
      timeout = 20_000,
    ): Promise<BridgeMessage> {
      const index = predicate ? queue.findIndex(predicate) : queue.length > 0 ? 0 : -1;

      if (index >= 0) {
        return Promise.resolve(queue.splice(index, 1)[0] as BridgeMessage);
      }

      return new Promise<BridgeMessage>((resolve, reject) => {
        const waiter: Waiter = {
          ...(predicate ? { predicate } : {}),
          resolve,
          reject,
          timer: setTimeout(() => {
            waiters.splice(waiters.indexOf(waiter), 1);
            reject(new Error('Timed out waiting for a bridge message'));
          }, timeout),
        };

        waiters.push(waiter);
      });
    },
  };
}

async function waitFor(
  check: () => Promise<boolean>,
  timeout = 30_000,
  interval = 100,
): Promise<void> {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    if (await check()) {
      return;
    }

    await new Promise((resolveDelay) => setTimeout(resolveDelay, interval));
  }

  throw new Error('Timed out waiting for the condition');
}

/**
 * Wait until the geometry of every tagged element stops changing. Vite injects
 * the stylesheet after the first render, which moves the elements around.
 */
async function waitForStableLayout(page: Page, timeout = 20_000): Promise<void> {
  const deadline = Date.now() + timeout;
  let previous = await layoutSnapshot(page);

  while (Date.now() < deadline) {
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
    const current = await layoutSnapshot(page);

    if (current === previous) {
      return;
    }

    previous = current;
  }

  throw new Error('The layout never settled');
}

function layoutSnapshot(page: Page): Promise<string> {
  return page.evaluate<string>(`JSON.stringify(
    [...document.querySelectorAll('[data-snoop-src]')].map((element) => {
      const rect = element.getBoundingClientRect();
      return [
        element.getAttribute('data-snoop-src'),
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      ].join(':');
    }),
  )`);
}
