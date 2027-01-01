import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { startSnoopServer, getSnoopOptions } = vi.hoisted(() => ({
  startSnoopServer: vi.fn(() => Promise.resolve()),
  getSnoopOptions: vi.fn(() => ({
    basePath: '/ui',
    appUrl: '/',
    cache: true,
    runtime: true,
    port: 4123,
  })),
}));

vi.mock('../src/index.js', () => ({ startSnoopServer, getSnoopOptions }));

async function flushDynamicImport(): Promise<void> {
  await vi.waitFor(() => {
    if (startSnoopServer.mock.calls.length === 0) {
      throw new Error('startSnoopServer not called yet');
    }
  });
}

describe('register', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.resetModules();
    startSnoopServer.mockClear();
    process.env.NODE_ENV = 'development';
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('starts the Snoop server in development', async () => {
    const { register } = await import('../src/register.js');
    register();
    await flushDynamicImport();

    expect(startSnoopServer).toHaveBeenCalledTimes(1);
    expect(startSnoopServer).toHaveBeenCalledWith(expect.objectContaining({ basePath: '/ui' }));
  });

  it('does nothing in production', async () => {
    process.env.NODE_ENV = 'production';
    const { register } = await import('../src/register.js');
    register();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(startSnoopServer).not.toHaveBeenCalled();
  });

  it('starts the server only once across repeated calls', async () => {
    const { register } = await import('../src/register.js');
    register();
    register();
    register();
    await flushDynamicImport();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(startSnoopServer).toHaveBeenCalledTimes(1);
  });

  it('starts again after unregister', async () => {
    const { register, unregister } = await import('../src/register.js');
    register();
    unregister();
    register();
    await vi.waitFor(() => expect(startSnoopServer).toHaveBeenCalledTimes(2));
  });
});

// Guards a real regression, not behavior: when `snoop-ui` is a workspace link,
// Next bundles `register.js` and, without these comments, also bundles the
// server, which then cannot load snoop.config.ts ("too dynamic"). A bundler
// or minifier that drops the comments brings the bug back.
describe('register native import', () => {
  it.each([
    ['source', new URL('../src/register.ts', import.meta.url)],
    ['built output', new URL('../dist/register.js', import.meta.url)],
  ])('keeps the bundler-ignore comments in the %s', async (_label, url) => {
    const { existsSync, readFileSync } = await import('node:fs');
    if (!existsSync(url)) return; // dist is absent before the first build
    const text = readFileSync(url, 'utf8');
    expect(text).toContain('webpackIgnore: true');
    expect(text).toContain('turbopackIgnore: true');
  });
});
