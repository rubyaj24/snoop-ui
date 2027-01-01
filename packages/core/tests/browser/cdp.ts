import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';

export interface Page {
  evaluate<T>(expression: string): Promise<T>;
  click(x: number, y: number): Promise<void>;
  close(): Promise<void>;
}

export interface Browser {
  newPage(url: string): Promise<Page>;
  close(): Promise<void>;
}

interface PendingCommand {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * Locate a Chromium-based browser. The checks run in environments that have
 * Chrome installed (CI runners) and skip when they do not.
 */
export async function findBrowser(): Promise<string | undefined> {
  const explicit = process.env.SNOOP_CHROME;
  if (explicit && existsSync(explicit)) {
    return explicit;
  }

  // Try using `which` to find the browser dynamically (works for browser-actions/setup-chrome)
  const whichCommands = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser'];
  for (const cmd of whichCommands) {
    try {
      const { spawnSync } = await import('node:child_process');
      const result = spawnSync('which', [cmd], { encoding: 'utf8' });
      if (result.status === 0 && result.stdout.trim() && existsSync(result.stdout.trim())) {
        return result.stdout.trim();
      }
    } catch {
      // Ignore errors
    }
  }

  const candidates = [
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(cache)) {
    const entries = await readdir(cache);

    for (const entry of entries) {
      if (!entry.startsWith('chromium')) {
        continue;
      }

      const binary = join(cache, entry, 'chrome-linux', 'chrome');
      if (existsSync(binary)) {
        return binary;
      }
    }
  }

  return undefined;
}

export async function launchBrowser(binary: string): Promise<Browser> {
  const profile = await mkdtemp(join(tmpdir(), 'snoop-chrome-'));
  const child = spawn(
    binary,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const port = await waitForDevToolsPort(child);

  return {
    async newPage(url: string): Promise<Page> {
      const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
        method: 'PUT',
      });

      if (!response.ok) {
        throw new Error(`Could not open a browser page: ${response.status}`);
      }

      const target = (await response.json()) as { webSocketDebuggerUrl?: string };
      if (!target.webSocketDebuggerUrl) {
        throw new Error('The browser did not return a debugging URL');
      }

      const page = await createPage(target.webSocketDebuggerUrl);
      await waitForLoad(page);
      return page;
    },

    async close(): Promise<void> {
      await stopBrowser(child);
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

async function createPage(url: string): Promise<Page> {
  const socket = new WebSocket(url);
  const pending = new Map<number, PendingCommand>();
  let nextId = 0;

  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });

  socket.on('message', (data) => {
    let message: unknown;

    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }

    if (typeof message !== 'object' || message === null) {
      return;
    }

    const id = (message as { id?: unknown }).id;
    if (typeof id !== 'number') {
      return;
    }

    const command = pending.get(id);
    if (!command) {
      return;
    }

    pending.delete(id);

    const error = (message as { error?: { message?: string } }).error;
    if (error) {
      command.reject(new Error(error.message ?? 'Browser command failed'));
      return;
    }

    command.resolve((message as { result?: unknown }).result);
  });

  function send(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const id = ++nextId;

    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  return {
    async evaluate<T>(expression: string): Promise<T> {
      const result = (await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      })) as {
        result?: { value?: T };
        exceptionDetails?: { exception?: { description?: string }; text?: string };
      };

      if (result.exceptionDetails) {
        throw new Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text ??
            'Evaluation failed',
        );
      }

      return result.result?.value as T;
    },

    async click(x: number, y: number): Promise<void> {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
    },

    async close(): Promise<void> {
      socket.close();
    },
  };
}

/**
 * `/json/new` returns before the document finishes loading, so an early
 * evaluate can run against about:blank or before the stylesheets are parsed.
 * Wait for a real document (not about:blank) in the complete state.
 */
async function waitForLoad(page: Page): Promise<void> {
  const deadline = Date.now() + 15_000;

  while (Date.now() < deadline) {
    const ready = await page.evaluate<boolean>(
      `document.readyState === 'complete' && location.href !== 'about:blank'`,
    );

    if (ready) {
      return;
    }

    await new Promise((done) => setTimeout(done, 25));
  }

  throw new Error('Timed out waiting for the browser page to load');
}

function waitForDevToolsPort(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let buffer = '';

    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for the browser debugging port'));
    }, 30_000);

    child.stderr?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(buffer);

      if (match?.[1]) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`The browser exited with code ${code}`));
    });
  });
}

/**
 * Stop the browser and wait for the process to exit. The profile directory is
 * only safe to remove once Chrome released it.
 */
async function stopBrowser(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve();
    }, 5_000);

    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });

    child.kill('SIGTERM');
  });
}
