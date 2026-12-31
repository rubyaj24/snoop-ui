import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

export interface InitOptions {
  cwd?: string;
  force?: boolean;
}

export interface InitResult {
  path: string;
}

const CONFIG_TEMPLATE = `import { defineConfig } from 'snoop-ui';

export default defineConfig({
  // include: ['src/**/*.{jsx,tsx}'],
  // exclude: ['**/*.stories.{js,jsx,ts,tsx}'],
  // tokens: ['src/styles/tokens.css'],
});
`;

export async function initConfig(options: InitOptions = {}): Promise<InitResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const path = resolve(cwd, 'snoop.config.ts');

  if (!options.force && (await exists(path))) {
    throw new Error(`A Snoop config already exists at ${path}. Use --force to overwrite it.`);
  }

  try {
    await writeFile(path, CONFIG_TEMPLATE, {
      encoding: 'utf8',
      flag: options.force ? 'w' : 'wx',
    });
  } catch (error) {
    if (!options.force && isAlreadyExists(error)) {
      throw new Error(`A Snoop config already exists at ${path}. Use --force to overwrite it.`, {
        cause: error,
      });
    }
    throw error;
  }

  return { path };
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST';
}

/**
 * The dev-only Next.js canvas route, relative to the app directory. The
 * `.snoop.tsx` extension makes it a page only in `next dev`: withSnoop() adds
 * that extension to `pageExtensions` in development, and `next build` ignores
 * the file. The folder has no leading `_` (that would be a private folder).
 */
export const CANVAS_ROUTE_FILE = 'snoop-canvas/page.snoop.tsx';

const CANVAS_ROUTE_TEMPLATE = `'use client';

// Snoop isolated canvas, added by \`snoop init\`. This is a page only in
// \`next dev\` (withSnoop adds the .snoop.tsx extension there); \`next build\`
// ignores it. Delete the snoop-canvas folder to remove it.
import SnoopCanvas from 'snoop-ui/next/canvas';

export default function SnoopCanvasPage() {
  return <SnoopCanvas />;
}
`;

export type CanvasRouteResult = { status: 'created' | 'already-present'; path: string };

/** Write the canvas route into the App Router directory, unless it already exists. */
export async function addCanvasRoute(options: {
  cwd?: string;
  appDir: string;
}): Promise<CanvasRouteResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const path = resolve(cwd, options.appDir, CANVAS_ROUTE_FILE);
  if (await exists(path)) return { status: 'already-present', path };
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, CANVAS_ROUTE_TEMPLATE, { encoding: 'utf8', flag: 'wx' });
  return { status: 'created', path };
}

/** Path marker used to detect an existing agent tag, whatever its host and port. */
export const NEXT_AGENT_PATH = '/__snoop/agent.js';
/** Default Snoop server port. */
export const DEFAULT_SNOOP_PORT = 4123;

interface LayoutOptions {
  cwd?: string;
  /** Snoop server port. Defaults to 4123. */
  port?: number;
}

/**
 * Builds the agent script tag with the given port.
 */
function buildAgentTag(port: number): string {
  const agentSrc = `http://127.0.0.1:${port}${NEXT_AGENT_PATH}`;
  return `{process.env.NODE_ENV === 'development' && <script type="module" src="${agentSrc}" />}`;
}

const LAYOUT_CANDIDATES = [
  'app/layout.tsx',
  'app/layout.jsx',
  'src/app/layout.tsx',
  'src/app/layout.jsx',
];

export type NextLayoutResult =
  | { status: 'not-next' }
  | { status: 'no-layout' }
  | { status: 'injected' | 'already-present'; path: string }
  | { status: 'manual'; path: string; reason: string };

/**
 * Adds a dev-only agent script tag to a Next.js App Router root layout.
 * Edits the file only when it has exactly one `<body>` tag and no marker yet.
 * Reads the port from snoop.config.ts if available, otherwise uses 4123.
 */
export async function injectNextLayout(options: LayoutOptions = {}): Promise<NextLayoutResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  if (!(await hasNextDependency(cwd))) return { status: 'not-next' };

  // Read port from snoop.config.ts if available
  const port = (await getSnoopPort(cwd)) ?? options.port ?? DEFAULT_SNOOP_PORT;
  const NEXT_AGENT_TAG = buildAgentTag(port);

  for (const candidate of LAYOUT_CANDIDATES) {
    const path = resolve(cwd, candidate);
    if (!(await exists(path))) continue;

    const source = await readFile(path, 'utf8');
    // Check for any existing agent script with any port
    if (source.includes(NEXT_AGENT_PATH)) return { status: 'already-present', path };

    const matches = [...source.matchAll(/<body\b[^>]*>/g)];
    const match = matches[0];
    if (matches.length !== 1 || !match || match[0].endsWith('/>') || match.index === undefined) {
      return { status: 'manual', path, reason: 'Could not find a single <body> element.' };
    }

    const end = match.index + match[0].length;
    const lineStart = source.lastIndexOf('\n', match.index) + 1;
    const indent = /^[ \t]*/.exec(source.slice(lineStart))?.[0] ?? '';
    const multiline = source[end] === '\n' || source.slice(end, end + 2) === '\r\n';
    const insertion = multiline ? `\n${indent}  ${NEXT_AGENT_TAG}` : NEXT_AGENT_TAG;
    await writeFile(path, source.slice(0, end) + insertion + source.slice(end), 'utf8');
    return { status: 'injected', path };
  }

  return { status: 'no-layout' };
}

async function getSnoopPort(cwd: string): Promise<number | undefined> {
  const configPath = resolve(cwd, 'snoop.config.ts');
  if (!(await exists(configPath))) return undefined;

  try {
    const source = await readFile(configPath, 'utf8');
    // Parse the port from the config file
    const match = source.match(/port\s*:\s*(\d+)/);
    if (match && match[1]) return parseInt(match[1], 10);
  } catch {
    // Ignore parse errors
  }
  return undefined;
}

async function hasNextDependency(cwd: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await readFile(resolve(cwd, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return Boolean(pkg.dependencies?.next ?? pkg.devDependencies?.next);
  } catch {
    return false;
  }
}
