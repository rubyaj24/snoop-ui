import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('withSnoop', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.resetModules();
    process.env.NODE_ENV = 'development';
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('preserves the app config and adds rewrites in development', async () => {
    const baseConfig = {
      reactStrictMode: true,
    };

    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop(baseConfig, {});

    expect(result.reactStrictMode).toBe(true);
    expect(typeof result.rewrites).toBe('function');
  });

  it('does not set experimental.instrumentationHook', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({}, {});
    expect(result.experimental).not.toHaveProperty('instrumentationHook');
  });

  it('adds webpack config in development', async () => {
    process.env.NODE_ENV = 'development';
    vi.resetModules();
    const { withSnoop: withSnoopDev } = await import('../src/index.js');

    const result = withSnoopDev({}, {});
    expect(typeof result.webpack).toBe('function');
  });

  it('adds a pre webpack tagging rule that runs before Next SWC', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({});
    const webpack = result.webpack as (config: unknown, opts: unknown) => WebpackResult;

    const tagged = webpack({ module: { rules: [] } }, { dev: true, isServer: false });
    const rules = tagged.module?.rules ?? [];
    expect(rules).toHaveLength(1);

    const rule = rules[0] as {
      test: RegExp;
      enforce?: string;
      exclude?: RegExp;
      use: Array<{ loader: string; options: { rootDir: string } }>;
    };
    expect(rule.enforce).toBe('pre');
    expect(rule.test.test('src/Button.tsx')).toBe(true);
    expect(rule.test.test('src/Button.jsx')).toBe(true);
    expect(rule.exclude?.test('/app/node_modules/pkg/index.tsx')).toBe(true);
    expect(rule.exclude?.test('/app/src/Button.tsx')).toBe(false);
    expect(rule.use[0]?.loader).toMatch(/loader\.cjs$/);
    expect(rule.use[0]?.options.rootDir).toBe(process.cwd());
  });

  it('does not add the webpack rule outside dev', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({});
    const webpack = result.webpack as (config: unknown, opts: unknown) => WebpackResult;

    const untouched = webpack({ module: { rules: [] } }, { dev: false, isServer: false });
    expect(untouched.module?.rules).toHaveLength(0);
  });

  it('adds turbopack rules in development', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({});
    const rules = (result.turbopack as { rules: Record<string, TurbopackRule> }).rules;

    expect(rules['*.tsx']?.loaders[0]?.loader).toMatch(/loader\.cjs$/);
    expect(rules['*.jsx']?.loaders[0]?.loader).toMatch(/loader\.cjs$/);
  });

  it('aliases Babel optional preset to a project-relative missing-module stub', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({ turbopack: { resolveAlias: { foo: './bar.js' } } });
    const alias = (result.turbopack as { resolveAlias: Record<string, string> }).resolveAlias;

    expect(alias.foo).toBe('./bar.js');
    const target = alias['@babel/preset-typescript/package.json'];
    expect(target).toMatch(/^\.{1,2}\/.*missing-module\.cjs$/);
  });

  it('keeps the app turbopack config and aliases in production', async () => {
    process.env.NODE_ENV = 'production';
    vi.resetModules();
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({
      turbopack: { root: '/app', resolveAlias: { foo: './bar.js' } },
    });
    const turbopack = result.turbopack as { root: string; resolveAlias: Record<string, string> };
    expect(turbopack.root).toBe('/app');
    expect(turbopack.resolveAlias.foo).toBe('./bar.js');
    expect(turbopack.resolveAlias['snoop-ui/next']).toMatch(/production-stub\.js$/);
  });

  it('ships a production stub whose register does nothing', async () => {
    const stub = await import('../src/production-stub.js');
    expect(stub.register()).toBeUndefined();
    const config = { reactStrictMode: true };
    expect(stub.withSnoop(config)).toBe(config);
  });

  it('omits dev-only wiring in production', async () => {
    process.env.NODE_ENV = 'production';
    vi.resetModules();
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({});

    // Turbopack (the Next 16 default): no tagging rules, only aliases that
    // replace the Snoop entry points with the no-op production stub.
    const turbopack = result.turbopack as {
      rules?: unknown;
      resolveAlias: Record<string, string>;
    };
    expect(turbopack.rules).toBeUndefined();
    for (const entry of [
      'snoop-ui/next',
      '@snoopui/adapter-next',
      '@snoopui/adapter-next/register',
    ]) {
      expect(turbopack.resolveAlias[entry]).toMatch(/^\.{1,2}\/.*production-stub\.js$/);
    }
    expect(result.rewrites).toBeUndefined();
    // Not external in production: that would trace Snoop into the deployment.
    expect(result.serverExternalPackages).toBeUndefined();

    // Production keeps Snoop out of the Node server bundle, without tagging.
    const webpack = result.webpack as (
      config: Record<string, unknown>,
      opts: unknown,
    ) => {
      module?: { rules?: unknown[] };
      externals?: unknown[];
    };
    const server = webpack({}, { dev: false, isServer: true, nextRuntime: 'nodejs' });
    expect(server.module?.rules).toBeUndefined();
    expect(server.externals).toHaveLength(1);
    const external = server.externals![0] as (
      data: { request?: string },
      cb: (error?: Error | null, result?: string) => void,
    ) => void;
    const resolved: Array<string | undefined> = [];
    external({ request: 'snoop-ui/next' }, (_error, result) => resolved.push(result));
    external({ request: 'react' }, (_error, result) => resolved.push(result));
    // An inline no-op module, so nothing is required or traced into the deployment.
    expect(resolved[0]).toMatch(/^var \{ register: function/);
    expect(resolved[0]).not.toContain('require');
    expect(resolved[1]).toBeUndefined();

    // Client and Edge compilations are left alone.
    expect(webpack({}, { dev: false, isServer: false }).externals).toBeUndefined();
    expect(
      webpack({}, { dev: false, isServer: true, nextRuntime: 'edge' }).externals,
    ).toBeUndefined();
  });

  it('keeps the Snoop server packages external in dev, merged with the app list', async () => {
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({ serverExternalPackages: ['sharp', 'snoop-ui'] });
    expect(result.serverExternalPackages).toEqual([
      'sharp',
      'snoop-ui',
      '@snoopui/adapter-next',
      '@snoopui/core',
      '@snoopui/runtime',
    ]);
  });

  it('includes the Next.js basePath in the default preview URL', async () => {
    const { withSnoop, getSnoopOptions } = await import('../src/index.js');
    withSnoop({ basePath: '/docs/' });
    expect(getSnoopOptions().appUrl).toMatch(/^http:\/\/localhost:\d+\/docs$/);
    withSnoop({}, { appUrl: 'http://localhost:9000/x' });
    expect(getSnoopOptions().appUrl).toBe('http://localhost:9000/x');
  });

  it('shares resolved options with the instrumentation hook', async () => {
    const { withSnoop, getSnoopOptions } = await import('../src/index.js');
    withSnoop({}, { port: 4400, allowedOrigins: ['http://app.test'] });

    expect(getSnoopOptions()).toMatchObject({
      port: 4400,
      allowedOrigins: ['http://app.test'],
      basePath: '/ui',
    });
  });
});

interface WebpackResult {
  module?: { rules?: unknown[] };
}

interface TurbopackRule {
  loaders: Array<{ loader: string }>;
}

describe('mergeSnoopRewrites', () => {
  const target = 'http://127.0.0.1:4123';
  const user = { source: '/old', destination: '/new' };

  it('appends Snoop rules after array rewrites, anchored to local hosts', async () => {
    const { mergeSnoopRewrites } = await import('../src/index.js');
    const merged = mergeSnoopRewrites([user], '/ui', target) as {
      afterFiles: Array<{ source: string; destination: string; has: unknown[] }>;
      beforeFiles: unknown[];
    };
    expect(merged.beforeFiles).toEqual([]);
    expect(merged.afterFiles[0]).toEqual(user);
    expect(merged.afterFiles.slice(1).map((r) => [r.source, r.destination])).toEqual([
      ['/ui', `${target}/ui`],
      ['/ui/:path*', `${target}/ui/:path*`],
      ['/__snoop/:path*', `${target}/__snoop/:path*`],
    ]);
    for (const rule of merged.afterFiles.slice(1)) {
      // Not prefixed with the app's own Next basePath.
      expect(rule).toMatchObject({ basePath: false });
      expect(rule.has).toEqual([{ type: 'host', value: '(localhost|127\\.0\\.0\\.1)' }]);
    }
  });

  it('keeps other groups of object rewrites and appends to afterFiles', async () => {
    const { mergeSnoopRewrites } = await import('../src/index.js');
    const merged = mergeSnoopRewrites(
      { beforeFiles: [user], afterFiles: [user], fallback: [user] },
      '/ui',
      target,
    ) as { beforeFiles: unknown[]; afterFiles: unknown[]; fallback: unknown[] };
    expect(merged.beforeFiles).toEqual([user]);
    expect(merged.fallback).toEqual([user]);
    expect(merged.afterFiles).toHaveLength(4);
  });

  it('sets a proxy timeout in development and keeps the user value', async () => {
    const { withSnoop } = await import('../src/index.js');
    const dev = withSnoop({}, {});
    expect((dev.experimental as { proxyTimeout: number }).proxyTimeout).toBeGreaterThan(30_000);
    const custom = withSnoop({ experimental: { proxyTimeout: 5 } }, {});
    expect((custom.experimental as { proxyTimeout: number }).proxyTimeout).toBe(5);
  });
});
