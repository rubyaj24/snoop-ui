import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSnoopServer, stopSnoopServer } from '../src/index.js';

const options = { basePath: '/ui', appUrl: '/', cache: false, runtime: true };
const originalCwd = process.cwd();
let project: string;

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function start(): Promise<number> {
  const port = await freePort();
  await startSnoopServer({ ...options, port });
  return port;
}

async function getJson(port: number, path: string, headers: Record<string, string> = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), 'snoop-next-config-'));
  await mkdir(join(project, 'src'));
  await writeFile(
    join(project, 'src', 'Card.tsx'),
    'export function Card() { return <div className="card">hi</div>; }\n',
  );
  await writeFile(
    join(project, 'package.json'),
    JSON.stringify({ name: 'p', devDependencies: { react: '^19.0.0' } }),
  );
  process.chdir(project);
});

afterEach(async () => {
  process.chdir(originalCwd);
  await stopSnoopServer();
  vi.restoreAllMocks();
  await rm(project, { recursive: true, force: true });
});

describe('snoop.config in the Next adapter', () => {
  it('uses the hardcoded defaults without a config file', async () => {
    const port = await start();
    const session = await getJson(port, '/__snoop/session');
    expect(session.body.sweep).toMatchObject({ maxRoutes: 20 });
    expect(session.body.editor).toBeUndefined();
    expect(session.body.capabilities).toMatchObject({ framework: 'next' });
  });

  it('honors sweep and editor settings from snoop.config', async () => {
    await writeFile(
      join(project, 'snoop.config.mjs'),
      "export default { editor: 'vscode://file/{file}:{line}:{col}', sweep: { routes: ['/a'], maxRoutes: 5 } };\n",
    );
    const port = await start();
    const session = await getJson(port, '/__snoop/session');
    expect(session.body.editor).toBe('vscode://file/{file}:{line}:{col}');
    expect(session.body.sweep).toMatchObject({ routes: ['/a'], maxRoutes: 5 });
  });

  it('honors include from snoop.config', async () => {
    await writeFile(
      join(project, 'snoop.config.mjs'),
      "export default { include: ['none/**'] };\n",
    );
    const port = await start();
    let status = await getJson(port, '/__snoop/status');
    for (let i = 0; i < 40 && status.body.status !== 'ready'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      status = await getJson(port, '/__snoop/status');
    }
    expect(status.body.status).toBe('ready');
    const manifest = await getJson(port, '/__snoop/manifest');
    expect(manifest.body.nodes).toEqual([]);
  });

  it('warns and falls back to defaults when the config is invalid', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await writeFile(join(project, 'snoop.config.mjs'), 'export default { include: 42 };\n');
    const port = await start();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('snoop.config');
    expect((await getJson(port, '/__snoop/session')).status).toBe(200);
  });

  it('serves /__snoop/tests rooted at the project directory', async () => {
    const port = await start();
    const session = await getJson(port, '/__snoop/session');
    let manifest = await getJson(port, '/__snoop/manifest');
    for (let i = 0; i < 20 && manifest.body.nodes.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 250));
      manifest = await getJson(port, '/__snoop/manifest');
    }
    const id = manifest.body.nodes[0]?.id as string;
    expect(id).toBeTruthy();
    const result = await getJson(port, `/__snoop/tests?component=${encodeURIComponent(id)}`, {
      'x-snoop-token': session.body.token as string,
    });
    expect(result.status).toBe(200);
    expect(result.body.file).toBe('src/Card.tsx');
    expect(result.body.runner).toBeNull();
  });
});
