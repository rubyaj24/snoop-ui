import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The script is plain ESM without type declarations.
import { rewriteLinks } from '../../scripts/package-readme.mjs';

const root = resolve(import.meta.dirname, '../..');
const source = join(root, 'packages/core/docs/README.md');
const rewrite = rewriteLinks as (markdown: string, file: string) => string;

describe('package README generation', () => {
  it('turns repository-relative links and images into GitHub URLs', () => {
    const out = rewrite(
      'See [runtime](../../runtime/docs/README.md), [rules](../../../docs/rules/README.md#confidence) and ![shot](../../../docs/assets/x.png "Shot").',
      source,
    );
    expect(out).toContain(
      '[runtime](https://github.com/rubyaj24/snoop-ui/blob/master/packages/runtime/docs/README.md)',
    );
    expect(out).toContain(
      '[rules](https://github.com/rubyaj24/snoop-ui/blob/master/docs/rules/README.md#confidence)',
    );
    expect(out).toContain(
      '![shot](https://github.com/rubyaj24/snoop-ui/raw/master/docs/assets/x.png "Shot")',
    );
  });

  it('leaves absolute URLs, mailto links and in-page anchors alone', () => {
    const text = '[a](https://example.com) [b](mailto:x@y.z) [c](#usage)';
    expect(rewrite(text, source)).toBe(text);
  });

  it('passes absolute badge images and their links through unchanged', () => {
    const badge =
      '[![npm version](https://img.shields.io/npm/v/snoop-ui)](https://www.npmjs.com/package/snoop-ui)';
    expect(rewrite(badge, source)).toBe(badge);
  });

  it('only produces links to files that exist in the repository', () => {
    const packages = ['core', 'runtime', 'cli', 'adapter-vite', 'unplugin'];
    const missing: string[] = [];
    for (const pkg of packages) {
      const file = join(root, 'packages', pkg, 'docs', 'README.md');
      const out = rewrite(readFileSync(file, 'utf8'), file);
      for (const [, path] of out.matchAll(
        /github\.com\/rubyaj24\/snoop-ui\/(?:blob|raw)\/master\/([^)#\s"]+)/g,
      )) {
        if (!existsSync(join(root, path!))) missing.push(`${pkg}: ${path}`);
      }
    }
    expect(missing).toEqual([]);
    expect(readdirSync(join(root, 'packages')).length).toBeGreaterThan(0);
  });
});
