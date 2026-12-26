import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createJiti } from 'jiti';
import { ConfigSchema, type ResolvedConfig, type SnoopConfig } from './schema/config.js';

const CONFIG_FILES = [
  'snoop.config.ts',
  'snoop.config.mts',
  'snoop.config.js',
  'snoop.config.mjs',
  'snoop.config.cjs',
] as const;

export interface LoadConfigOptions {
  cwd?: string;
  configFile?: string;
  /**
   * Values applied under the user's config before validation. Adapters use this
   * to keep their own include/exclude defaults when the config omits them.
   */
  defaults?: Partial<SnoopConfig>;
  /** Skip reading a config file and use only `defaults`. */
  skipFile?: boolean;
}

export function defineConfig(config: SnoopConfig): SnoopConfig {
  return config;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function findConfigFile(options: LoadConfigOptions = {}): Promise<string | undefined> {
  const cwd = options.cwd ?? process.cwd();

  if (options.configFile) {
    const candidate = resolve(cwd, options.configFile);
    if (!(await exists(candidate))) {
      throw new Error(`Snoop config not found: ${candidate}`);
    }
    return candidate;
  }

  for (const name of CONFIG_FILES) {
    const candidate = resolve(cwd, name);
    if (await exists(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

export async function loadConfig(options: LoadConfigOptions = {}): Promise<ResolvedConfig> {
  const configFile = options.skipFile ? undefined : await findConfigFile(options);

  if (!configFile) {
    return ConfigSchema.parse({ ...options.defaults });
  }

  const jiti = createJiti(import.meta.url, { interopDefault: true });

  let loaded: unknown;
  try {
    loaded = await jiti.import(configFile);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to load Snoop config at ${configFile}: ${message}`, {
      cause: error,
    });
  }

  const raw = isRecord(loaded) && 'default' in loaded ? loaded.default : loaded;
  const result = ConfigSchema.safeParse(
    options.defaults && isRecord(raw) ? { ...options.defaults, ...raw } : (raw ?? options.defaults),
  );

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid Snoop config at ${configFile}:\n${details}`);
  }

  return result.data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
