import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScanService, type ScanStatus } from '../../src/server/index.js';

const temporaryDirectories: string[] = [];

async function createProject(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-service-'));
  temporaryDirectories.push(directory);
  await mkdir(join(directory, 'src'), { recursive: true });
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('createScanService', () => {
  it('starts idle, publishes scanning, then publishes the manifest', async () => {
    const cwd = await createProject();
    await writeFile(
      join(cwd, 'src/App.tsx'),
      'export function App() { return <main>Hello</main>; }\n',
      'utf8',
    );

    const service = createScanService({ cwd, cache: false });
    const statuses: ScanStatus[] = [];
    service.subscribe((snapshot) => statuses.push(snapshot.status));

    expect(service.getSnapshot().status).toBe('idle');

    const pending = service.refresh();
    expect(service.getSnapshot().status).toBe('scanning');

    const snapshot = await pending;

    expect(snapshot.status).toBe('ready');
    expect(snapshot.manifest.nodes.map((node) => node.name)).toEqual(['App']);
    expect(snapshot.stats?.components).toBe(1);
    expect(statuses).toEqual(['scanning', 'ready']);
    expect(service.token).toMatch(/^[a-f0-9]{48}$/);

    service.dispose();
  });

  it('queues a refresh that arrives while a scan is running', async () => {
    const cwd = await createProject();
    const service = createScanService({ cwd, cache: false });
    const statuses: ScanStatus[] = [];
    service.subscribe((snapshot) => statuses.push(snapshot.status));

    const first = service.refresh();
    const second = service.refresh();

    await Promise.all([first, second]);
    await vi.waitFor(() => expect(service.getSnapshot().status).toBe('ready'));

    expect(statuses.filter((status) => status === 'scanning')).toHaveLength(2);
    expect(statuses.filter((status) => status === 'ready')).toHaveLength(2);

    service.dispose();
  });

  it('stops publishing after dispose', async () => {
    const cwd = await createProject();
    const service = createScanService({ cwd, cache: false });
    const statuses: ScanStatus[] = [];
    service.subscribe((snapshot) => statuses.push(snapshot.status));

    service.dispose();
    const snapshot = await service.refresh();

    expect(snapshot.status).toBe('idle');
    expect(statuses).toEqual([]);
  });

  it('isolates subscriber failures', async () => {
    const cwd = await createProject();
    const service = createScanService({ cwd, cache: false });
    const statuses: ScanStatus[] = [];

    service.subscribe(() => {
      throw new Error('transport failed');
    });
    service.subscribe((snapshot) => statuses.push(snapshot.status));

    await service.refresh();

    expect(statuses).toEqual(['scanning', 'ready']);
    service.dispose();
  });
});
