import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeImpactGraph } from '../../src/rules/impact.js';
import { scanProject } from '../../src/scanner/index.js';

const fixturesDir = resolve(import.meta.dirname, '../fixtures/cascade-impact');

describe('computeImpactGraph unused tokens', () => {
  it('counts a token used only inside another token definition as used', async () => {
    const { manifest, styles } = await scanProject({
      cwd: resolve(fixturesDir, 'token-in-token'),
      cache: false,
    });
    const graph = computeImpactGraph(manifest, styles);
    expect(Object.keys(manifest.tokens)).toEqual(
      expect.arrayContaining(['--purple-600', '--brand', '--orphan']),
    );
    expect(graph.unusedTokens).not.toContain('--purple-600');
    expect(graph.unusedTokens).not.toContain('--brand');
    expect(graph.unusedTokens).toContain('--orphan');
  });
});
