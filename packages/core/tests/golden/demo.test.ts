import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ManifestSchema } from '../../src/schema/index.js';
import { scanProject } from '../../src/scanner/index.js';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const goldenPath = join(repositoryRoot, 'tests', 'golden', 'demo.manifest.json');
const demos = ['demo-modern', 'demo-legacy'] as const;

describe('demo fixtures', () => {
  it.each(demos)('scans %s to the shared golden manifest', async (demo) => {
    const { manifest } = await scanProject({
      cwd: join(repositoryRoot, 'examples', demo),
      cache: false,
    });

    expect(ManifestSchema.safeParse(manifest).success).toBe(true);

    if (process.env.UPDATE_GOLDEN === '1') {
      await writeFile(goldenPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }

    const golden = JSON.parse(await readFile(goldenPath, 'utf8')) as unknown;
    expect(manifest).toEqual(golden);
  });

  it('keeps both demos byte-identical so resolver results stay comparable', async () => {
    const [modern, legacy] = await Promise.all(
      demos.map(async (demo) => {
        const { manifest } = await scanProject({
          cwd: join(repositoryRoot, 'examples', demo),
          cache: false,
        });
        return JSON.stringify(manifest, null, 2);
      }),
    );

    expect(modern).toBe(legacy);
  });
});
