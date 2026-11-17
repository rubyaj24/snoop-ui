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
