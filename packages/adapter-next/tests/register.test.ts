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

// Next 15.0 Turbopack (`experimental.turbo`) evaluates the instrumentation
// chunk in a `vm` context without `importModuleDynamically`, so the native
// `import()` rejects with "A dynamic import callback was not specified" and the
// server never started. These tests run the built register.js the same way.
describe('register without a dynamic import callback', () => {
  const builtUrl = new URL('../dist/register.js', import.meta.url);

  async function runInVm(entryDir: string): Promise<{ errors: string[] }> {
    const { readFileSync } = await import('node:fs');
    const { pathToFileURL } = await import('node:url');
    const vm = await import('node:vm');
    const moduleUrl = pathToFileURL(`${entryDir}/register.js`).href;
    const body = readFileSync(builtUrl, 'utf8')
      .replace(/^\/\/# sourceMappingURL=.*$/m, '')
      .replaceAll('import.meta.url', JSON.stringify(moduleUrl))
      .replace(/export\s*\{([^}]*)\};?/, 'return {$1};');
    const factory = vm.runInThisContext(`(function () {${body}\n})`) as () => {
      register: () => void;
    };
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((message: unknown) => {
      errors.push(String(message));
    });
    try {
      factory().register();
      await vi.waitFor(
        () => {
          const g = globalThis as { __snoopVmStarted?: unknown };
          if (!g.__snoopVmStarted && errors.length === 0) throw new Error('pending');
        },
        { timeout: 2000 },
      );
    } finally {
      spy.mockRestore();
    }
    return { errors };
  }

  const originalEnv = process.env.NODE_ENV;
  beforeEach(() => {
    process.env.NODE_ENV = 'development';
    delete (globalThis as { __snoopVmStarted?: unknown }).__snoopVmStarted;
  });
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    delete (globalThis as { __snoopVmStarted?: unknown }).__snoopVmStarted;
  });

  it('confirms native import() rejects in this context', async () => {
    const vm = await import('node:vm');
    const run = vm.runInThisContext('(() => import("node:path"))') as () => Promise<unknown>;
    await expect(run()).rejects.toThrow(/dynamic import callback was not specified/);
  });

  it('starts the server through the require() fallback', async () => {
    const { existsSync, mkdtempSync, writeFileSync } = await import('node:fs');
    if (!existsSync(builtUrl)) return; // dist is absent before the first build
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(`${tmpdir()}/snoop-register-`);
    writeFileSync(`${dir}/package.json`, '{"type":"module"}');
    writeFileSync(
      `${dir}/index.js`,
      [
        'export function getSnoopOptions() { return { port: 4123 }; }',
        'export async function startSnoopServer(o) { globalThis.__snoopVmStarted = o; }',
      ].join('\n'),
    );
    const { errors } = await runInVm(dir);
    expect(errors).toEqual([]);
    expect((globalThis as { __snoopVmStarted?: unknown }).__snoopVmStarted).toEqual({ port: 4123 });
  });

  it('logs a plain-language error with a troubleshooting pointer when loading fails', async () => {
    const { existsSync, mkdtempSync } = await import('node:fs');
    if (!existsSync(builtUrl)) return;
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(`${tmpdir()}/snoop-register-missing-`);
    const { errors } = await runInVm(dir);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^\[snoop\] Snoop could not start its server, so \/ui will not load/);
    expect(errors[0]).toContain('dynamic import callback was not specified');
    expect(errors[0]).toContain('docs/troubleshooting.md');
  });
});

// The fallback uses require(esm), which refuses modules with top-level await.
// Keep the real server entry loadable that way.
describe('server entry under require()', () => {
  it('loads the built index.js with createRequire', async () => {
    const { existsSync } = await import('node:fs');
    const entry = new URL('../dist/index.js', import.meta.url);
    if (!existsSync(entry)) return; // dist is absent before the first build
    const { requireServerEntry } = await import('../src/register.js');
    const mod = requireServerEntry(entry.href) as Record<string, unknown>;
    expect(typeof mod.startSnoopServer).toBe('function');
    expect(typeof mod.getSnoopOptions).toBe('function');
  });
});
