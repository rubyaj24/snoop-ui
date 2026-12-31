import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject } from '../src/cli/detect.ts';
import { automaticSteps, buildPlan, formatPlan } from '../src/cli/plan.ts';

const temporaryDirectories: string[] = [];

async function project(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'snoop-plan-'));
  temporaryDirectories.push(directory);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), content);
  }
  return directory;
}

const pkg = (deps: Record<string, string>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ name: 'app', dependencies: deps, ...extra });

const NEXT_LAYOUT = `export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
`;

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe('detectProject', () => {
  it('detects a Vite + React app, its package manager and libraries', async () => {
    const cwd = await project({
      'package.json': pkg(
        { react: '^19.0.0', vite: '^8.0.0', tailwindcss: '^4.0.0' },
        { devDependencies: { vitest: '^5.0.0' } },
      ),
      'pnpm-lock.yaml': '',
      'tsconfig.json': '{}',
      'vite.config.ts': 'export default {}',
    });
    expect(detectProject(cwd)).toMatchObject({
      framework: 'vite-react',
      packageManager: 'pnpm',
      react: '^19.0.0',
      typescript: true,
      tailwind: '^4.0.0',
      testRunner: 'vitest',
      files: { viteConfig: 'vite.config.ts' },
      wired: { vitePlugin: false },
    });
  });

  it('detects the Next.js App Router with a src/app layout', async () => {
    const cwd = await project({
      'package.json': pkg({ next: '15.5.0', react: '^19.0.0' }),
      'package-lock.json': '{}',
      'next.config.mjs': 'export default {}',
      'src/app/layout.tsx': NEXT_LAYOUT,
    });
    expect(detectProject(cwd)).toMatchObject({
      framework: 'next-app',
      packageManager: 'npm',
      files: { appDir: 'src/app', layout: 'src/app/layout.tsx', nextConfig: 'next.config.mjs' },
    });
  });

  it('tells the Pages Router, server-rendered Vite frameworks, CRA and monorepo roots apart', async () => {
    const cases: Array<[Record<string, string>, string]> = [
      [
        { 'package.json': pkg({ next: '15.5.0', react: '19' }), 'pages/index.tsx': '' },
        'next-pages',
      ],
      [
        { 'package.json': pkg({ '@tanstack/react-start': '1', react: '19', vite: '8' }) },
        'tanstack-start',
      ],
      [
        { 'package.json': pkg({ '@react-router/dev': '7', react: '19', vite: '8' }) },
        'react-router',
      ],
      [{ 'package.json': pkg({ '@remix-run/dev': '2', react: '18' }) }, 'remix'],
      [{ 'package.json': pkg({ 'react-scripts': '5', react: '18' }) }, 'create-react-app'],
      [{ 'package.json': pkg({}, { workspaces: ['apps/*'] }) }, 'workspace-root'],
      // A root that hoists react and vite but has no Vite config of its own.
      [
        { 'package.json': pkg({ react: '19', vite: '8' }), 'pnpm-workspace.yaml': '' },
        'workspace-root',
      ],
      [{ 'package.json': pkg({ lodash: '4' }) }, 'unknown'],
    ];
    for (const [files, framework] of cases) {
      expect(detectProject(await project(files)).framework).toBe(framework);
    }
  });

  it('notices Snoop pieces that are already wired', async () => {
    const cwd = await project({
      'package.json': pkg({ next: '15.5.0', react: '19' }),
      'next.config.ts': "import { withSnoop } from 'snoop-ui/next';\nexport default withSnoop({});",
      'instrumentation.ts': "await import('snoop-ui/next')",
      'app/layout.tsx': '<body><script src="http://127.0.0.1:4123/__snoop/agent.js" /></body>',
      'app/snoop-canvas/page.snoop.tsx': '',
      'snoop.config.ts': 'export default {}',
    });
    const plan = buildPlan(detectProject(cwd));
    expect(plan.steps.every((step) => step.kind === 'done')).toBe(true);
    expect(automaticSteps(plan)).toEqual([]);
  });
});

it('points a monorepo root at its app packages', async () => {
  const cwd = await project({
    'package.json': pkg({}, { workspaces: ['apps/*'] }),
    'apps/web/package.json': pkg({ react: '19', vite: '8' }),
    'apps/docs/package.json': pkg({ react: '19', next: '15.5.0' }),
    'packages/utils/package.json': pkg({ lodash: '4' }),
  });
  const plan = buildPlan(detectProject(cwd));
  expect(plan.supported).toBe(false);
  expect(formatPlan(plan)).toContain('snoop init --cwd apps/docs\n  snoop init --cwd apps/web');
});

it('finds a test runner installed in a parent workspace', async () => {
  const root = await project({
    'node_modules/.bin/vitest': '',
    'apps/web/package.json': pkg({ react: '19', vite: '8' }),
    'apps/web/vite.config.ts': '',
  });
  expect(detectProject(join(root, 'apps/web')).testRunner).toBe('vitest');
});

describe('buildPlan', () => {
  it('plans a Vite app: Snoop creates the config, the plugin edit is shown as code', async () => {
    const cwd = await project({
      'package.json': pkg({ react: '19', vite: '8' }),
      'vite.config.ts': 'export default {}',
    });
    const plan = buildPlan(detectProject(cwd));
    expect(plan.supported).toBe(true);
    expect(plan.steps.map((step) => step.kind)).toEqual(['create-config', 'manual']);
    const text = formatPlan(plan);
    expect(text).toContain("import snoop from 'snoop-ui/vite';");
    expect(text).toContain('[you]    Add the Snoop plugin to vite.config.ts');
  });

  it('plans a Next.js app: config and layout by Snoop, instrumentation and next.config by you', async () => {
    const cwd = await project({
      'package.json': pkg({ next: '15.5.0', react: '19' }),
      'tsconfig.json': '{}',
      'next.config.ts': 'export default {}',
      'app/layout.tsx': NEXT_LAYOUT,
    });
    const plan = buildPlan(detectProject(cwd), { port: 4200 });
    expect(plan.steps.map((step) => step.kind)).toEqual([
      'create-config',
      'layout-agent',
      'canvas-route',
      'manual',
      'manual',
    ]);
    expect(plan.steps[2]).toMatchObject({ file: 'app/snoop-canvas/page.snoop.tsx' });
    expect(plan.steps[3]).toMatchObject({ file: 'instrumentation.ts' });
    expect(plan.steps[4]).toMatchObject({ file: 'next.config.ts' });
    expect(automaticSteps(plan).map((step) => step.kind)).toEqual([
      'create-config',
      'layout-agent',
      'canvas-route',
    ]);
    expect(plan.start.join('\n')).toContain('http://127.0.0.1:4200/ui');
  });

  it('makes no plan for unsupported projects and explains why', async () => {
    const plan = buildPlan(
      detectProject(
        await project({ 'package.json': pkg({ '@tanstack/react-start': '1', react: '19' }) }),
      ),
    );
    expect(plan.supported).toBe(false);
    expect(plan.steps).toEqual([]);
    expect(formatPlan(plan)).toMatch(
      /TanStack Start renders its HTML on the server[\s\S]*No changes were made/,
    );
  });
});

describe('snoop init', () => {
  const cliSource = resolve(import.meta.dirname, '../src/cli/index.ts');
  const tsx = resolve(import.meta.dirname, '../../../node_modules/.bin/tsx');
  const run = (cwd: string, args: string[]) =>
    execFileSync(tsx, [cliSource, 'init', '--cwd', cwd, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const canRun = existsSync(tsx);

  it.runIf(canRun)(
    'prints the plan and writes nothing without --yes when not interactive',
    async () => {
      const cwd = await project({
        'package.json': pkg({ next: '15.5.0', react: '19' }),
        'app/layout.tsx': NEXT_LAYOUT,
      });
      const output = run(cwd, []);
      expect(output).toContain('Next.js (App Router)');
      expect(output).toContain('No changes made. Run `snoop init --yes`');
      expect(existsSync(join(cwd, 'snoop.config.ts'))).toBe(false);
      expect(await readFile(join(cwd, 'app/layout.tsx'), 'utf8')).toBe(NEXT_LAYOUT);
    },
  );

  it.runIf(canRun)('changes nothing with --dry-run', async () => {
    const cwd = await project({ 'package.json': pkg({ react: '19', vite: '8' }) });
    expect(run(cwd, ['--dry-run', '--yes'])).toContain('Dry run: no changes made.');
    expect(existsSync(join(cwd, 'snoop.config.ts'))).toBe(false);
  });

  it.runIf(canRun)('applies only the [snoop] steps with --yes', async () => {
    const cwd = await project({
      'package.json': pkg({ next: '15.5.0', react: '19' }),
      'next.config.ts': 'export default {}',
      'app/layout.tsx': NEXT_LAYOUT,
    });
    const output = run(cwd, ['--yes']);
    expect(output).toContain('Created snoop.config.ts.');
    expect(await readFile(join(cwd, 'app/layout.tsx'), 'utf8')).toContain('/__snoop/agent.js');
    expect(await readFile(join(cwd, 'next.config.ts'), 'utf8')).toBe('export default {}');
    expect(existsSync(join(cwd, 'instrumentation.ts'))).toBe(false);
    expect(output).toContain('Next: finish the 2 [you] steps above');
  });
});
