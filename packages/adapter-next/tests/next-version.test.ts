import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const dirs: string[] = [];
const originalEnv = process.env.NODE_ENV;

function appWithNext(version: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'snoop-next-version-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'package.json'), '{"name":"app","private":true}\n');
  mkdirSync(join(dir, 'node_modules', 'next'), { recursive: true });
  writeFileSync(
    join(dir, 'node_modules', 'next', 'package.json'),
    JSON.stringify({ name: 'next', version }),
  );
  return dir;
}

async function withSnoopIn(dir: string, config: Record<string, unknown>, env: string) {
  process.env.NODE_ENV = env;
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  vi.resetModules();
  const { withSnoop } = await import('../src/index.js');
  return withSnoop(config);
}

afterEach(() => {
  vi.restoreAllMocks();
  process.env.NODE_ENV = originalEnv;
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Next.js version compatibility', () => {
  it('detects Next before 15.3 as using experimental.turbo', async () => {
    const { usesExperimentalTurbo } = await import('../src/index.js');
    expect(usesExperimentalTurbo(appWithNext('15.0.4'))).toBe(true);
    expect(usesExperimentalTurbo(appWithNext('15.2.9'))).toBe(true);
    expect(usesExperimentalTurbo(appWithNext('15.3.0'))).toBe(false);
    expect(usesExperimentalTurbo(appWithNext('16.0.0'))).toBe(false);
    expect(usesExperimentalTurbo(tmpdir())).toBe(false);
  });

  it('puts dev Turbopack rules in experimental.turbo on Next 15.1, keeping app settings', async () => {
    const result = await withSnoopIn(
      appWithNext('15.1.7'),
      { experimental: { ppr: true, turbo: { rules: { '*.svg': { loaders: ['svgr'] } } } } },
      'development',
    );
    const experimental = result.experimental as {
      ppr: boolean;
      turbo: { rules: Record<string, { loaders: Array<{ loader: string } | string> }> };
    };
    expect(result.turbopack).toBeUndefined();
    expect(experimental.ppr).toBe(true);
    expect(experimental.turbo.rules['*.svg']?.loaders).toEqual(['svgr']);
    expect((experimental.turbo.rules['*.tsx']?.loaders[0] as { loader: string }).loader).toMatch(
      /loader\.cjs$/,
    );
  });

  it('adds no Turbopack config in production on Next 15.1', async () => {
    const result = await withSnoopIn(appWithNext('15.1.7'), {}, 'production');
    expect(result.turbopack).toBeUndefined();
    expect(result.experimental).toBeUndefined();
    expect(typeof result.webpack).toBe('function');
  });

  it('keeps the top-level turbopack key on Next 16', async () => {
    const result = await withSnoopIn(appWithNext('16.0.0'), {}, 'development');
    expect(result.experimental).not.toHaveProperty('turbo');
    expect((result.turbopack as { rules: Record<string, unknown> }).rules['*.tsx']).toBeDefined();
  });
});
