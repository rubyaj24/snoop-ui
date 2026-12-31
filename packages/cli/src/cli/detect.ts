import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CANVAS_ROUTE_FILE } from './init.js';

export type ProjectFramework =
  | 'next-app'
  | 'next-pages'
  | 'vite-react'
  | 'tanstack-start'
  | 'react-router'
  | 'remix'
  | 'create-react-app'
  | 'workspace-root'
  | 'unknown';

export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'bun';

export interface DetectedProject {
  cwd: string;
  framework: ProjectFramework;
  packageManager: PackageManager;
  /** Version range of react from package.json, when present. */
  react?: string;
  typescript: boolean;
  tailwind?: string;
  testRunner?: 'vitest' | 'jest';
  /** Files that matter for setup, relative to cwd. */
  files: {
    snoopConfig?: string;
    viteConfig?: string;
    nextConfig?: string;
    /** Next.js App Router directory: `app` or `src/app`. */
    appDir?: string;
    layout?: string;
    instrumentation?: string;
  };
  /** For a monorepo root: app packages (relative paths) that look supported. */
  workspaceApps?: string[];
  /** Snoop pieces already in place. */
  wired: {
    vitePlugin: boolean;
    withSnoop: boolean;
    instrumentation: boolean;
    layoutAgent: boolean;
    /** The dev-only Next.js canvas route file exists. */
    canvasRoute: boolean;
  };
}

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  workspaces?: unknown;
  packageManager?: string;
};

function readJson(path: string): PackageJson | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as PackageJson;
  } catch {
    return undefined;
  }
}

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

function firstExisting(cwd: string, candidates: readonly string[]): string | undefined {
  return candidates.find((candidate) => existsSync(join(cwd, candidate)));
}

function detectPackageManager(cwd: string, pkg: PackageJson | undefined): PackageManager {
  const declared = pkg?.packageManager?.split('@')[0];
  if (declared === 'pnpm' || declared === 'yarn' || declared === 'npm' || declared === 'bun') {
    return declared;
  }
  // Walk up so a package inside a workspace picks up the root lockfile.
  let dir = cwd;
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(dir, 'pnpm-lock.yaml'))) return 'pnpm';
    if (existsSync(join(dir, 'yarn.lock'))) return 'yarn';
    if (existsSync(join(dir, 'bun.lockb')) || existsSync(join(dir, 'bun.lock'))) return 'bun';
    if (existsSync(join(dir, 'package-lock.json'))) return 'npm';
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return 'npm';
}

/** A test runner installed here or in a parent workspace's node_modules/.bin. */
function installedTestRunner(cwd: string): 'vitest' | 'jest' | undefined {
  let dir = cwd;
  for (let depth = 0; depth < 6; depth += 1) {
    for (const runner of ['vitest', 'jest'] as const) {
      if (existsSync(join(dir, 'node_modules', '.bin', runner))) return runner;
    }
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

/** App packages under the usual workspace folders that use React with Vite or Next.js. */
function findWorkspaceApps(cwd: string): string[] {
  const apps: string[] = [];
  for (const folder of ['apps', 'packages', 'examples']) {
    let entries: string[];
    try {
      entries = readdirSync(join(cwd, folder));
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      const pkg = readJson(join(cwd, folder, entry, 'package.json'));
      const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
      if (deps.react && (deps.vite || deps.next)) apps.push(`${folder}/${entry}`);
    }
  }
  return apps.slice(0, 5);
}

const VITE_CONFIGS = ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs'];
const NEXT_CONFIGS = ['next.config.ts', 'next.config.mjs', 'next.config.js', 'next.config.cjs'];

/**
 * Inspect a project directory without changing anything: framework, package
 * manager, libraries, and which Snoop pieces are already wired. Never throws.
 */
export function detectProject(directory: string): DetectedProject {
  const cwd = resolve(directory);
  const pkg = readJson(join(cwd, 'package.json'));
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const has = (name: string) => typeof deps[name] === 'string';

  const viteConfig = firstExisting(cwd, VITE_CONFIGS);
  const nextConfig = firstExisting(cwd, NEXT_CONFIGS);
  const appDir = firstExisting(cwd, ['src/app', 'app']);
  const layout = appDir
    ? firstExisting(
        cwd,
        ['tsx', 'jsx', 'js'].map((ext) => `${appDir}/layout.${ext}`),
      )
    : undefined;
  const instrumentationBase = appDir?.startsWith('src/')
    ? 'src/instrumentation'
    : 'instrumentation';
  const instrumentation = firstExisting(
    cwd,
    ['ts', 'js'].map((ext) => `${instrumentationBase}.${ext}`),
  );
  const pagesDir = firstExisting(cwd, ['src/pages', 'pages']);

  // A workspace root may hoist react and vite as dev dependencies without being
  // an app itself; it is an app only when it has its own Vite or Next setup.
  const isWorkspace = pkg?.workspaces !== undefined || existsSync(join(cwd, 'pnpm-workspace.yaml'));
  const hasOwnApp = Boolean(viteConfig ?? nextConfig ?? appDir);

  let framework: ProjectFramework;
  if (isWorkspace && !hasOwnApp) {
    framework = 'workspace-root';
  } else if (has('next')) {
    framework = appDir || !pagesDir ? 'next-app' : 'next-pages';
  } else if (has('@tanstack/react-start') || has('@tanstack/start')) {
    framework = 'tanstack-start';
  } else if (has('@react-router/dev')) {
    framework = 'react-router';
  } else if (has('@remix-run/dev') || has('@remix-run/react')) {
    framework = 'remix';
  } else if (has('react-scripts')) {
    framework = 'create-react-app';
  } else if (has('vite') && has('react')) {
    framework = 'vite-react';
  } else {
    framework = 'unknown';
  }

  const tailwind = deps.tailwindcss ?? deps['@tailwindcss/vite'] ?? deps['@tailwindcss/postcss'];
  const testRunner =
    (has('vitest') ? 'vitest' : has('jest') ? 'jest' : undefined) ?? installedTestRunner(cwd);
  const workspaceApps = framework === 'workspace-root' ? findWorkspaceApps(cwd) : [];
  const snoopConfig = firstExisting(cwd, [
    'snoop.config.ts',
    'snoop.config.mts',
    'snoop.config.js',
  ]);

  return {
    cwd,
    framework,
    packageManager: detectPackageManager(cwd, pkg),
    ...(deps.react ? { react: deps.react } : {}),
    typescript: existsSync(join(cwd, 'tsconfig.json')),
    ...(tailwind ? { tailwind } : {}),
    ...(testRunner ? { testRunner } : {}),
    ...(workspaceApps.length > 0 ? { workspaceApps } : {}),
    files: {
      ...(snoopConfig ? { snoopConfig } : {}),
      ...(viteConfig ? { viteConfig } : {}),
      ...(nextConfig ? { nextConfig } : {}),
      ...(appDir ? { appDir } : {}),
      ...(layout ? { layout } : {}),
      ...(instrumentation ? { instrumentation } : {}),
    },
    wired: {
      vitePlugin: viteConfig ? readText(join(cwd, viteConfig)).includes('snoop-ui/vite') : false,
      withSnoop: nextConfig ? readText(join(cwd, nextConfig)).includes('withSnoop') : false,
      instrumentation: instrumentation
        ? readText(join(cwd, instrumentation)).includes('snoop-ui/next')
        : false,
      layoutAgent: layout ? readText(join(cwd, layout)).includes('/__snoop/agent.js') : false,
      canvasRoute: appDir ? existsSync(join(cwd, appDir, CANVAS_ROUTE_FILE)) : false,
    },
  };
}

export const FRAMEWORK_LABELS: Record<ProjectFramework, string> = {
  'next-app': 'Next.js (App Router)',
  'next-pages': 'Next.js (Pages Router)',
  'vite-react': 'Vite + React',
  'tanstack-start': 'TanStack Start',
  'react-router': 'React Router (framework mode)',
  remix: 'Remix',
  'create-react-app': 'Create React App',
  'workspace-root': 'Monorepo root',
  unknown: 'Unknown',
};
