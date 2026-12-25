import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectTestRunner,
  findComponentTestFiles,
  listProjectTestFiles,
  runComponentTests,
  selectComponentTestFiles,
} from '../../src/server/tests.js';

const temporaryDirectories: string[] = [];

async function makeProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'snoop-tests-'));
  temporaryDirectories.push(root);
  await mkdir(join(root, 'src/components'), { recursive: true });
  await mkdir(join(root, 'tests'), { recursive: true });
  await mkdir(join(root, 'node_modules/.bin'), { recursive: true });
  await writeFile(join(root, 'src/components/Button.tsx'), 'export function Button() {}\n', 'utf8');
  return root;
}

async function installFakeVitest(root: string, body: string): Promise<void> {
  const bin = join(root, 'node_modules/.bin/vitest');
  await writeFile(bin, `#!/bin/sh\n${body}\n`, 'utf8');
  await chmod(bin, 0o755);
}

afterEach(async () => {
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

describe('detectTestRunner', () => {
  it('finds the local vitest or jest binary', async () => {
    const root = await makeProject();
    await installFakeVitest(root, 'exit 0');
    expect(detectTestRunner(root)?.runner).toBe('vitest');

    await rm(join(root, 'node_modules/.bin/vitest'));
    const jestBin = join(root, 'node_modules/.bin/jest');
    await writeFile(jestBin, '#!/bin/sh\nexit 0\n', 'utf8');
    await chmod(jestBin, 0o755);
    expect(detectTestRunner(root)?.runner).toBe('jest');
  });

  it('returns undefined when no runner is installed nearby', async () => {
    const root = await mkdtemp(join(tmpdir(), 'snoop-empty-'));
    temporaryDirectories.push(root);
    // Search stops at the temp root; a global runner is never used.
    expect(detectTestRunner(root)).toBeUndefined();
  });
});

describe('component test discovery', () => {
  it('selects test files by component name and by relative import', async () => {
    const root = await makeProject();
    await writeFile(join(root, 'src/components/Button.test.tsx'), '', 'utf8');
    await writeFile(
      join(root, 'tests/Card.spec.tsx'),
      "import { Button } from '../../src/components/Button';\n",
      'utf8',
    );
    await writeFile(join(root, 'tests/Unrelated.test.tsx'), '', 'utf8');

    const files = await listProjectTestFiles(root);
    expect(files).toEqual([
      'src/components/Button.test.tsx',
      'tests/Card.spec.tsx',
      'tests/Unrelated.test.tsx',
    ]);
    expect(selectComponentTestFiles(files, 'src/components/Button.tsx', 'Button')).toEqual([
      'src/components/Button.test.tsx',
    ]);
  });

  it('matches a test file that imports the component', async () => {
    const root = await makeProject();
    const testFile = 'tests/Card.spec.tsx';
    await writeFile(
      join(root, testFile),
      "import { Button } from '../src/components/Button.js';\n",
      'utf8',
    );
    const result = await findComponentTestFiles(root, 'src/components/Button.tsx', 'Button');
    expect(result).toContain(testFile);
  });
});

describe('runComponentTests', () => {
  it.skipIf(process.platform === 'win32')('parses JSON reports from the local runner', async () => {
    const root = await makeProject();
    await writeFile(join(root, 'src/components/Button.test.tsx'), '', 'utf8');
    await installFakeVitest(
      root,
      `for arg in "$@"; do
  case "$arg" in
    --outputFile=*) out="\${arg#--outputFile=}" ;;
  esac
done
cat > "$out" <<'JSON'
{"numTotalTests":2,"testResults":[{"name":"/project/src/components/Button.test.tsx","status":"failed","assertionResults":[{"fullName":"Button renders","status":"passed","duration":3.5},{"fullName":"Button handles click","status":"failed","failureMessages":["boom"]}]}]}
JSON`,
    );

    const result = await runComponentTests({
      root,
      componentFile: 'src/components/Button.tsx',
      componentName: 'Button',
      timeoutMs: 5_000,
    });

    expect(result.runner).toBe('vitest');
    expect(result.runnerError).toBeUndefined();
    expect(result.total).toBe(2);
    expect(result.passed).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.tests[1]?.message).toBe('boom');
  });

  it.skipIf(process.platform === 'win32')('reports a timeout without hanging', async () => {
    const root = await makeProject();
    await writeFile(join(root, 'src/components/Button.test.tsx'), '', 'utf8');
    await installFakeVitest(root, 'sleep 30');

    const result = await runComponentTests({
      root,
      componentFile: 'src/components/Button.tsx',
      componentName: 'Button',
      timeoutMs: 200,
    });

    expect(result.runner).toBe('vitest');
    expect(result.runnerError).toMatch(/timed out/i);
  });
});
