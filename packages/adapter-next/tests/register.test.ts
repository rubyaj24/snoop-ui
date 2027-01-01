import { existsSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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

// pnpm's bin shims set NODE_PATH to the workspace's hoisted `.pnpm/node_modules`,
// where the real `@snoopui/adapter-next` lives. Drop it for this file so package
// resolution sees only the layouts the tests build.
const savedNodePath = process.env.NODE_PATH;
function reinitNodePaths(): void {
  (createRequire(import.meta.url)('node:module') as { _initPaths: () => void })._initPaths();
}
beforeAll(() => {
  delete process.env.NODE_PATH;
  reinitNodePaths();
});
afterAll(() => {
  if (savedNodePath !== undefined) process.env.NODE_PATH = savedNodePath;
  reinitNodePaths();
});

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
    // Keep package resolution from the app dir away from the real adapter so
    // only the mocked `./index.js` next to register.ts is a candidate.
    vi.spyOn(process, 'cwd').mockReturnValue(tmpdir());
    vi.resetModules();
    startSnoopServer.mockClear();
    process.env.NODE_ENV = 'development';
  });

  afterEach(() => {
    vi.mocked(process.cwd).mockRestore();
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
// `import()` rejects with "A dynamic import callback was not specified". It
// also bundles register.js, so `import.meta.url` is a project-relative virtual
// path, not the real file location. These tests run the built register.js
// under both conditions and expect the server entry to be found by package
// resolution from the app directory.
describe('register when bundled by Turbopack', () => {
  const builtUrl = new URL('../dist/register.js', import.meta.url);
  const bundledMetaUrl = '[project]/packages/adapter-next/dist/register.js';
  const fakeServer = [
    'export function getSnoopOptions() { return { port: 4123 }; }',
    'export async function startSnoopServer(o) { globalThis.__snoopVmStarted = o; }',
  ].join('\n');

  async function runInVm(appDir: string): Promise<{ errors: string[] }> {
    const { readFileSync } = await import('node:fs');
    const vm = await import('node:vm');
    const body = readFileSync(builtUrl, 'utf8')
      .replace(/^\/\/# sourceMappingURL=.*$/m, '')
      .replaceAll('import.meta.url', JSON.stringify(bundledMetaUrl))
      .replace(/export\s*\{([^}]*)\};?/, 'return {$1};');
    const factory = vm.runInThisContext(`(function () {${body}\n})`) as () => {
      register: () => void;
    };
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((message: unknown) => {
      errors.push(String(message));
    });
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(appDir);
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
      cwd.mockRestore();
    }
    return { errors };
  }

  async function tempDir(label: string): Promise<string> {
    const { mkdtempSync, realpathSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    return realpathSync(mkdtempSync(`${tmpdir()}/snoop-${label}-`));
  }

  async function writeAdapter(root: string): Promise<void> {
    const { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(`${root}/dist`, { recursive: true });
    writeFileSync(
      `${root}/package.json`,
      JSON.stringify({ name: '@snoopui/adapter-next', type: 'module', main: 'dist/index.js' }),
    );
    writeFileSync(`${root}/dist/index.js`, fakeServer);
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

  it('finds the server in an npm layout (node_modules/@snoopui/adapter-next)', async () => {
    const { existsSync, mkdirSync, writeFileSync } = await import('node:fs');
    if (!existsSync(builtUrl)) return; // dist is absent before the first build
    const app = await tempDir('npm');
    writeFileSync(`${app}/package.json`, '{"type":"module"}');
    mkdirSync(`${app}/node_modules/@snoopui`, { recursive: true });
    await writeAdapter(`${app}/node_modules/@snoopui/adapter-next`);
    const { errors } = await runInVm(app);
    expect(errors).toEqual([]);
    expect((globalThis as { __snoopVmStarted?: unknown }).__snoopVmStarted).toEqual({ port: 4123 });
  });

  it('finds the server through snoop-ui, including a symlinked pnpm-style layout', async () => {
    const { existsSync, mkdirSync, symlinkSync, writeFileSync } = await import('node:fs');
    if (!existsSync(builtUrl)) return;
    const root = await tempDir('pnpm');
    const app = `${root}/apps/web`;
    const store = `${root}/store/snoop-ui`;
    mkdirSync(`${app}/node_modules`, { recursive: true });
    mkdirSync(`${store}/node_modules/@snoopui`, { recursive: true });
    writeFileSync(`${app}/package.json`, '{"type":"module"}');
    writeFileSync(`${store}/package.json`, '{"name":"snoop-ui","type":"module"}');
    await writeAdapter(`${store}/node_modules/@snoopui/adapter-next`);
    symlinkSync(store, `${app}/node_modules/snoop-ui`, 'dir');
    const { errors } = await runInVm(app);
    expect(errors).toEqual([]);
    expect((globalThis as { __snoopVmStarted?: unknown }).__snoopVmStarted).toEqual({ port: 4123 });
  });

  it('logs a plain-language error with a troubleshooting pointer when nothing resolves', async () => {
    const { existsSync } = await import('node:fs');
    if (!existsSync(builtUrl)) return;
    const { errors } = await runInVm(await tempDir('missing'));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^\[snoop\] Snoop could not start its server, so \/ui will not load/);
    expect(errors[0]).toContain('Could not find snoop-ui or @snoopui/adapter-next');
    expect(errors[0]).toContain('docs/troubleshooting.md');
  });

  it('resolves the real server entry from examples/demo-next (workspace link)', async () => {
    const { existsSync, realpathSync } = await import('node:fs');
    const app = new URL('../../../examples/demo-next', import.meta.url).pathname;
    const entry = new URL('../dist/index.js', import.meta.url).pathname;
    if (!existsSync(entry) || !existsSync(`${app}/node_modules/snoop-ui`)) return;
    const { serverEntryCandidates } = await import('../src/register.js');
    expect(serverEntryCandidates(app)).toEqual([realpathSync(entry)]);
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

describe('server entry lookup order and diagnostics', () => {
  async function tempDir(label: string): Promise<string> {
    const { mkdtempSync, realpathSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    return realpathSync(mkdtempSync(`${tmpdir()}/snoop-${label}-`));
  }

  function writeAdapter(root: string, fs: typeof NodeFs): void {
    fs.mkdirSync(`${root}/dist`, { recursive: true });
    fs.writeFileSync(
      `${root}/package.json`,
      JSON.stringify({ name: '@snoopui/adapter-next', type: 'module', main: 'dist/index.js' }),
    );
    fs.writeFileSync(`${root}/dist/index.js`, 'export {};');
  }

  it('prefers the adapter reached through snoop-ui over a direct copy', async () => {
    const fs = await import('node:fs');
    const app = await tempDir('order');
    fs.writeFileSync(`${app}/package.json`, '{"type":"module"}');
    writeAdapter(`${app}/node_modules/@snoopui/adapter-next`, fs);
    fs.mkdirSync(`${app}/node_modules/snoop-ui/node_modules/@snoopui`, { recursive: true });
    fs.writeFileSync(`${app}/node_modules/snoop-ui/package.json`, '{"name":"snoop-ui"}');
    writeAdapter(`${app}/node_modules/snoop-ui/node_modules/@snoopui/adapter-next`, fs);
    const { serverEntryCandidates } = await import('../src/register.js');
    expect(serverEntryCandidates(app)).toEqual([
      `${app}/node_modules/snoop-ui/node_modules/@snoopui/adapter-next/dist/index.js`,
      `${app}/node_modules/@snoopui/adapter-next/dist/index.js`,
    ]);
  });
});

describe('server entry failure message', () => {
  it.skipIf(!existsSync(new URL('../dist/register.js', import.meta.url)))(
    'shows the wrong-directory hint when package resolution failed but the module URL candidate exists (needs a built dist)',
    async () => {
      const fs = await import('node:fs');
      const { tmpdir } = await import('node:os');
      const dir = fs.realpathSync(fs.mkdtempSync(`${tmpdir()}/snoop-hint-`));
      fs.writeFileSync(`${dir}/index.js`, "throw new Error('boom');");
      fs.writeFileSync(`${dir}/package.json`, '{"type":"module"}');
      const builtUrl = new URL('../dist/register.js', import.meta.url);
      const vm = await import('node:vm');
      const body = fs
        .readFileSync(builtUrl, 'utf8')
        .replace(/^\/\/# sourceMappingURL=.*$/m, '')
        .replaceAll('import.meta.url', JSON.stringify(`file://${dir}/register.js`))
        .replace(/export\s*\{([^}]*)\};?/, 'return {$1};');
      const factory = vm.runInThisContext(`(function () {${body}\n})`) as () => {
        register: () => void;
      };
      const errors: string[] = [];
      const spy = vi.spyOn(console, 'error').mockImplementation((m: unknown) => {
        errors.push(String(m));
      });
      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(tmpdir());
      const env = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        factory().register();
        await vi.waitFor(() => expect(errors).toHaveLength(1), { timeout: 2000 });
      } finally {
        spy.mockRestore();
        cwd.mockRestore();
        process.env.NODE_ENV = env;
      }
      expect(errors[0]).toContain('Could not find snoop-ui or @snoopui/adapter-next');
      expect(errors[0]).toContain('Run Next from the app directory.');
      expect(errors[0]).toContain('boom');
    },
  );
});

describe('warnIfNotAppDir', () => {
  async function appDir(pkg: unknown): Promise<string> {
    const fs = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = fs.realpathSync(fs.mkdtempSync(`${tmpdir()}/snoop-cwd-`));
    if (pkg !== undefined) fs.writeFileSync(`${dir}/package.json`, JSON.stringify(pkg));
    return dir;
  }

  it('warns once when the directory has no package.json or does not depend on snoop-ui', async () => {
    const { warnIfNotAppDir } = await import('../src/register.js');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(warnIfNotAppDir(await appDir(undefined))).toBe(true);
      expect(warnIfNotAppDir(await appDir({ dependencies: { next: '15.0.0' } }))).toBe(true);
      expect(warn).toHaveBeenCalledTimes(2);
      expect(String(warn.mock.calls[0]?.[0])).toContain('Run Next from the app directory');
    } finally {
      warn.mockRestore();
    }
  });

  it('stays quiet when the app depends on snoop-ui or the adapter', async () => {
    const { warnIfNotAppDir } = await import('../src/register.js');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(warnIfNotAppDir(await appDir({ devDependencies: { 'snoop-ui': '^0.6.0' } }))).toBe(
        false,
      );
      expect(warnIfNotAppDir(await appDir({ peerDependencies: { 'snoop-ui': '*' } }))).toBe(false);
      expect(
        warnIfNotAppDir(await appDir({ dependencies: { '@snoopui/adapter-next': 'workspace:*' } })),
      ).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('accepts a snoop-ui install under cwd but not a hoisted one above it', async () => {
    const fs = await import('node:fs');
    const { warnIfNotAppDir } = await import('../src/register.js');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const root = await appDir({ private: true });
      fs.mkdirSync(`${root}/node_modules/snoop-ui`, { recursive: true });
      fs.writeFileSync(`${root}/node_modules/snoop-ui/package.json`, '{"name":"snoop-ui"}');
      const sub = `${root}/packages/other`;
      fs.mkdirSync(sub, { recursive: true });
      fs.writeFileSync(`${sub}/package.json`, '{}');
      expect(warnIfNotAppDir(sub)).toBe(true);
      expect(warnIfNotAppDir(root)).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });
});
