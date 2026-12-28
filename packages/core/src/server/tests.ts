import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir, rm, mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { toPosixPath } from '../utils/paths.js';

export type TestRunner = 'vitest' | 'jest';

export interface ComponentTest {
  name: string;
  file: string | undefined;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number | undefined;
  message: string | undefined;
}

export interface ComponentTestResult {
  runner: TestRunner | null;
  runnerError: string | undefined;
  files: string[];
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  tests: ComponentTest[];
}

export interface RunComponentTestsOptions {
  root: string;
  /** Posix path relative to `root`, taken from the manifest. */
  componentFile: string;
  componentName: string;
  timeoutMs?: number;
}

const TEST_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'build',
  '.next',
  '.snoop',
  'coverage',
  '.git',
  '.turbo',
]);
const MAX_TEST_FILES = 20;
const MAX_WALK_FILES = 4000;
const MAX_MESSAGE_LENGTH = 2000;

interface RawAssertion {
  fullName?: unknown;
  title?: unknown;
  ancestorTitles?: unknown;
  status?: unknown;
  duration?: unknown;
  failureMessages?: unknown;
}

interface RawSuite {
  name?: unknown;
  status?: unknown;
  message?: unknown;
  assertionResults?: unknown;
}

interface RawReport {
  numTotalTests?: unknown;
  testResults?: unknown;
}

/** Find the project's local test runner, walking up workspace parents. */
export function detectTestRunner(root: string): { runner: TestRunner; bin: string } | undefined {
  let current = resolve(root);

  for (let depth = 0; depth < 6; depth += 1) {
    for (const runner of ['vitest', 'jest'] as const) {
      const bin = join(current, 'node_modules', '.bin', runner);
      if (existsSync(bin)) return { runner, bin };
    }

    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return undefined;
}

function isTestFile(file: string): boolean {
  const base = file.split('/').pop() ?? '';
  const ext = extname(base);
  if (!TEST_EXTENSIONS.has(ext)) return false;
  const stem = base.slice(0, -ext.length);
  return /(?:\.|_)test$/.test(stem) || /(?:\.|_)spec$/.test(stem) || stem === 'test';
}

function baseNameWithoutExtension(file: string): string {
  const base = file.split('/').pop() ?? '';
  const ext = extname(base);
  return ext ? base.slice(0, -ext.length) : base;
}

function componentStem(file: string): string {
  const base = baseNameWithoutExtension(file);
  return base.replace(/(?:\.|_)test$/, '').replace(/(?:\.|_)spec$/, '');
}

/**
 * List test files in the project, bounded to keep the dev server responsive.
 * Throws when the walk budget is exceeded so a huge tree never hangs a request.
 */
export async function listProjectTestFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const base = resolve(root);

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (files.length > MAX_WALK_FILES) return;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          await walk(join(dir, entry.name));
        }
        continue;
      }

      if (!entry.isFile()) continue;
      const absolute = join(dir, entry.name);
      const rel = toPosixPath(relative(base, absolute));
      if (isTestFile(rel)) files.push(rel);
    }
  }

  await walk(base);
  return files.sort();
}

/**
 * Select test files that belong to a component: matching filename (for example
 * `Button.test.tsx`) or an explicit relative import of the component file.
 */
export function selectComponentTestFiles(
  testFiles: readonly string[],
  componentFile: string,
  componentName: string,
): string[] {
  const stem = componentStem(componentFile);
  const selected = new Set<string>();

  for (const testFile of testFiles) {
    const testStem = componentStem(testFile);
    if (testStem === stem || testStem === componentName) {
      selected.add(testFile);
    }
  }

  return [...selected].sort();
}

/** Find test files for a component by filename or by relative import. */
export async function findComponentTestFiles(
  root: string,
  componentFile: string,
  componentName: string,
): Promise<string[]> {
  const allTestFiles = await listProjectTestFiles(root);
  const selected = new Set(selectComponentTestFiles(allTestFiles, componentFile, componentName));

  for (const testFile of allTestFiles) {
    if (!selected.has(testFile) && (await fileImportsComponent(root, testFile, componentFile))) {
      selected.add(testFile);
    }
  }

  return [...selected].sort();
}

async function fileImportsComponent(
  root: string,
  testFile: string,
  componentFile: string,
): Promise<boolean> {
  let content: string;
  try {
    content = await readFile(resolve(root, testFile), 'utf8');
  } catch {
    return false;
  }

  const withoutExt = componentFile.replace(/\.[^.]+$/, '');
  const target = toPosixPath(relative(dirname(testFile), withoutExt));
  if (!target.startsWith('.')) return false;

  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`['"]${escaped}(?:\\.[cm]?[jt]sx?)?['"]`);
  return pattern.test(content);
}

function mapStatus(value: unknown): ComponentTest['status'] {
  if (value === 'passed') return 'passed';
  if (value === 'failed') return 'failed';
  return 'skipped';
}

function readMessage(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const first = value.find(
      (entry): entry is string => typeof entry === 'string' && entry.length > 0,
    );
    return first?.slice(0, MAX_MESSAGE_LENGTH);
  }
  return typeof value === 'string' && value.length > 0
    ? value.slice(0, MAX_MESSAGE_LENGTH)
    : undefined;
}

function parseReport(report: RawReport, files: readonly string[]): ComponentTestResult['tests'] {
  const tests: ComponentTest[] = [];
  const suites = Array.isArray(report.testResults) ? report.testResults : [];

  for (const suite of suites as RawSuite[]) {
    const suiteName = typeof suite.name === 'string' ? suite.name : undefined;
    const suiteFile = files.find((file) => suiteName?.endsWith(file));
    const suiteMessage = readMessage(suite.message);
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];

    if (assertions.length === 0 && suite.status === 'failed') {
      tests.push({
        name: suiteName ?? 'Test suite failed to load',
        file: suiteFile,
        status: 'failed',
        durationMs: undefined,
        message: suiteMessage,
      });
      continue;
    }

    for (const assertion of assertions as RawAssertion[]) {
      const titles = Array.isArray(assertion.ancestorTitles)
        ? assertion.ancestorTitles.filter((title): title is string => typeof title === 'string')
        : [];
      const title = typeof assertion.title === 'string' ? assertion.title : '';
      const name =
        typeof assertion.fullName === 'string' && assertion.fullName.length > 0
          ? assertion.fullName
          : [...titles, title].filter(Boolean).join(' › ') || 'Unnamed test';
      tests.push({
        name,
        file: suiteFile,
        status: mapStatus(assertion.status),
        durationMs:
          typeof assertion.duration === 'number' && Number.isFinite(assertion.duration)
            ? assertion.duration
            : undefined,
        message: readMessage(assertion.failureMessages) ?? suiteMessage,
      });
    }
  }

  return tests;
}

function emptyResult(runner: TestRunner | null, runnerError?: string): ComponentTestResult {
  return {
    runner,
    runnerError,
    files: [],
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    tests: [],
  };
}

function runBinary(
  bin: string,
  args: string[],
  root: string,
  timeoutMs: number,
): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolvePromise) => {
    const detached = process.platform !== 'win32';
    const child = spawn(bin, args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    });

    const terminate = (signal: NodeJS.Signals): void => {
      if (detached && child.pid) {
        try {
          process.kill(-child.pid, signal);
          return;
        } catch {
          // Fall back to killing the direct child.
        }
      }
      child.kill(signal);
    };

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const maxOutput = 8192;

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout = (stdout + chunk).slice(-maxOutput);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-maxOutput);
    });

    const killTimer = setTimeout(() => {
      timedOut = true;
      terminate('SIGKILL');
    }, timeoutMs + 2000);

    const timeout = setTimeout(() => {
      timedOut = true;
      terminate('SIGTERM');
    }, timeoutMs);

    child.on('error', (error) => {
      clearTimeout(timeout);
      clearTimeout(killTimer);
      resolvePromise({
        code: null,
        stdout,
        stderr: `${stderr}\n${error.message}`.trim(),
        timedOut,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timeout);
      clearTimeout(killTimer);
      resolvePromise({ code, stdout, stderr, timedOut });
    });
  });
}

/**
 * Run the project's Vitest or Jest tests for one component. Spawns the local
 * binary with an argument array (never a shell), writes its JSON report to a
 * temporary directory outside the project, and kills it on timeout.
 */
export async function runComponentTests(
  options: RunComponentTestsOptions,
): Promise<ComponentTestResult> {
  const root = resolve(options.root);
  const componentFile = toPosixPath(options.componentFile);
  const timeoutMs = options.timeoutMs ?? 60_000;

  const detected = detectTestRunner(root);
  if (!detected) {
    return emptyResult(
      null,
      'No local Vitest or Jest installation found. Install vitest or jest in the project to run component tests.',
    );
  }

  // Reject manifest paths that escape the project root.
  const absoluteComponent = resolve(root, componentFile);
  if (!absoluteComponent.startsWith(`${root}${sep}`) || !existsSync(absoluteComponent)) {
    return emptyResult(detected.runner, `Component file "${componentFile}" is not available.`);
  }

  // A file name that starts with '-' would be read as a runner option, so it is skipped.
  const files = (await findComponentTestFiles(root, componentFile, options.componentName))
    .filter((file) => !file.startsWith('-'))
    .slice(0, MAX_TEST_FILES);
  if (files.length === 0) {
    return { ...emptyResult(detected.runner), files: [] };
  }

  const tempDir = await mkdtemp(join(tmpdir(), 'snoop-tests-'));
  const outputFile = join(tempDir, 'report.json');

  try {
    const args =
      detected.runner === 'vitest'
        ? ['run', '--reporter=json', `--outputFile=${outputFile}`, '--no-color', ...files]
        : ['--json', `--outputFile=${outputFile}`, '--runInBand', '--no-color', ...files];

    const run = await runBinary(detected.bin, args, root, timeoutMs);
    let report: RawReport | undefined;

    try {
      const statResult = await stat(outputFile);
      if (statResult.isFile()) {
        report = JSON.parse(await readFile(outputFile, 'utf8')) as RawReport;
      }
    } catch {
      report = undefined;
    }

    if (!report) {
      const detail = run.timedOut
        ? `Test run timed out after ${Math.round(timeoutMs / 1000)}s.`
        : (run.stderr || run.stdout).trim().slice(-MAX_MESSAGE_LENGTH) ||
          `The ${detected.runner} runner exited with code ${String(run.code)}.`;
      return { ...emptyResult(detected.runner, detail), files };
    }

    const tests = parseReport(report, files);
    return {
      runner: detected.runner,
      runnerError: undefined,
      files,
      total: tests.length,
      passed: tests.filter((test) => test.status === 'passed').length,
      failed: tests.filter((test) => test.status === 'failed').length,
      skipped: tests.filter((test) => test.status === 'skipped').length,
      tests,
    };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
