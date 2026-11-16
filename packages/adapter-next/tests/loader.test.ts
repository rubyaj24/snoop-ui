import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import snoopLoader from '../src/loader.js';

interface LoaderResult {
  err: Error | null;
  code: string | undefined;
}

function runLoader(source: string, resourcePath: string): Promise<LoaderResult> {
  return new Promise((resolve) => {
    const context = {
      resourcePath,
      sourceMap: null,
      async: () => () => undefined,
      getOptions: () => ({}),
      callback: (err: Error | null, code?: string) => resolve({ err, code }),
    };
    snoopLoader.call(context, source);
  });
}

describe('snoopLoader', () => {
  it('passes non-JSX files through untouched', async () => {
    const source = 'export const answer = 42;\n';
    const result = await runLoader(source, join(process.cwd(), 'src/utils.ts'));

    expect(result.err).toBeNull();
    expect(result.code).toBe(source);
  });

  it('tags intrinsic elements in .tsx files with a cwd-relative path', async () => {
    const source = 'export const Button = () => <button>Hi</button>;\n';
    const result = await runLoader(source, join(process.cwd(), 'src/Button.tsx'));

    expect(result.err).toBeNull();
    expect(result.code).toBe(
      'export const Button = () => <button data-snoop-src="src/Button.tsx:1:29">Hi</button>;\n',
    );
  });

  it('tags intrinsic elements in .jsx files and skips components', async () => {
    const source = 'export const Card = () => <div><Button /></div>;\n';
    const result = await runLoader(source, join(process.cwd(), 'src/Card.jsx'));

    expect(result.err).toBeNull();
    expect(result.code).toBe(
      'export const Card = () => <div data-snoop-src="src/Card.jsx:1:27"><Button /></div>;\n',
    );
  });

  it('never fails the dev server on a file it cannot parse', async () => {
    const source = 'export const Broken = () => <div;\n';
    const result = await runLoader(source, join(process.cwd(), 'src/Broken.tsx'));

    expect(result.err).toBeNull();
    expect(typeof result.code).toBe('string');
  });

  it('leaves node_modules files untouched', async () => {
    const source = 'export const Vendor = () => <div>Vendor</div>;\n';
    const result = await runLoader(source, join(process.cwd(), 'node_modules/pkg/index.tsx'));

    expect(result.err).toBeNull();
    expect(result.code).toBe(source);
  });
});
