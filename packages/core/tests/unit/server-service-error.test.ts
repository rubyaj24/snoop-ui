import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScanService } from '../../src/server/service.js';

const state = vi.hoisted(() => ({ cwd: '' }));

vi.mock('../../src/scanner/index.js', () => ({
  scanProject: vi.fn(async () => {
    throw new Error(`cannot parse ${state.cwd}/src/App.tsx`);
  }),
}));

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('createScanService failures', () => {
  it('publishes a sanitized scan error and keeps the last manifest', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'snoop-service-error-'));
    temporaryDirectories.push(cwd);
    state.cwd = cwd;
    await writeFile(join(cwd, 'placeholder.txt'), 'x', 'utf8');

    const errors: unknown[] = [];
    const service = createScanService({
      cwd,
      onError: (error) => errors.push(error),
    });

    const snapshot = await service.refresh();

    expect(snapshot.status).toBe('error');
    expect(snapshot.error).toBe('cannot parse ./src/App.tsx');
    expect(errors).toHaveLength(1);
    expect(snapshot.manifest.nodes).toEqual([]);

    service.dispose();
  });
});
