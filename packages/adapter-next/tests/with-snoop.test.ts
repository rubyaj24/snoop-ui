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
    expect(result.experimental).toBeUndefined();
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

  it('omits dev-only wiring in production', async () => {
    process.env.NODE_ENV = 'production';
    vi.resetModules();
    const { withSnoop } = await import('../src/index.js');
    const result = withSnoop({});

    expect(result.turbopack).toBeUndefined();
    expect(result.rewrites).toBeUndefined();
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
