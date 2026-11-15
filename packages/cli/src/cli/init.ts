import { access, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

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
