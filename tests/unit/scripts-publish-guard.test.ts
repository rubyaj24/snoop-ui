import { describe, expect, it } from 'vitest';
// @ts-expect-error The script is plain ESM without type declarations.
import { checkPublishGuard } from '../../scripts/publish-guard.mjs';

type Pkg = { name: string; version: string; private?: boolean };
type Result = { ok: true; tag: string } | { ok: false; errors: string[] };
const check = checkPublishGuard as (input: {
  branch: string;
  packages: Pkg[];
  pre: { mode?: string; tag?: string } | null;
}) => Result;

const pkgs = (version: string): Pkg[] => [
  { name: 'snoop-ui', version },
  { name: '@snoopui/core', version },
];
const pre = { mode: 'pre', tag: 'alpha' };

describe('publish guard', () => {
  it('allows stable versions on master with the latest tag', () => {
    expect(check({ branch: 'master', packages: pkgs('0.6.5'), pre: null })).toEqual({
      ok: true,
      tag: 'latest',
    });
  });

  it('rejects a prerelease on master', () => {
    const result = check({ branch: 'master', packages: pkgs('0.7.0-alpha.1'), pre: null });
    expect(result.ok).toBe(false);
  });

  it('allows alpha versions on next with pre mode and the alpha tag', () => {
    expect(check({ branch: 'next', packages: pkgs('0.7.0-alpha.2'), pre })).toEqual({
      ok: true,
      tag: 'alpha',
    });
  });

  it('rejects next without pre.json', () => {
    const result = check({ branch: 'next', packages: pkgs('0.7.0-alpha.1'), pre: null });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('pre.json');
  });

  it('rejects next when pre.json is not in alpha pre mode', () => {
    expect(
      check({
        branch: 'next',
        packages: pkgs('0.7.0-alpha.1'),
        pre: { mode: 'exit', tag: 'alpha' },
      }).ok,
    ).toBe(false);
    expect(
      check({ branch: 'next', packages: pkgs('0.7.0-alpha.1'), pre: { mode: 'pre', tag: 'beta' } })
        .ok,
    ).toBe(false);
  });

  it('rejects non-alpha prereleases and stable versions on next', () => {
    expect(check({ branch: 'next', packages: pkgs('0.7.0-beta.1'), pre }).ok).toBe(false);
    expect(check({ branch: 'next', packages: pkgs('0.6.5'), pre }).ok).toBe(false);
  });

  it('rejects other branches', () => {
    const result = check({ branch: 'feature/x', packages: pkgs('0.6.5'), pre: null });
    expect(result.ok).toBe(false);
  });

  it('ignores private packages', () => {
    const packages = [
      ...pkgs('0.6.5'),
      { name: '@snoopui/unplugin', version: '0.0.1-x', private: true },
    ];
    expect(check({ branch: 'master', packages, pre: null }).ok).toBe(true);
  });
});
