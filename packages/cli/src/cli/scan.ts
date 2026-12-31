import { resolve } from 'node:path';
import { loadConfig } from '@snoopui/core/config.js';
import {
  scanProject,
  writeManifest,
  writeBaseline,
  type ScanResult,
} from '@snoopui/core/scanner/index.js';

export interface ScanOptions {
  cwd?: string;
  out?: string;
  configFile?: string;
  cache?: boolean;
  updateBaseline?: boolean;
}

export interface ScanCommandResult {
  result: ScanResult;
  outPath: string;
  baselinePath?: string;
}

export const DEFAULT_MANIFEST_PATH = '.snoop/manifest.json';
export const DEFAULT_BASELINE_PATH = '.snoop/baseline.json';

export async function runScan(options: ScanOptions = {}): Promise<ScanCommandResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const config = await loadConfig({
    cwd,
    ...(options.configFile ? { configFile: options.configFile } : {}),
  });

  const result = await scanProject({
    cwd,
    include: config.include,
    exclude: config.exclude,
    tokens: config.tokens,
    extractCandidate: config.extractCandidate,
    rules: config.rules,
    cache: options.cache,
  });

  const outPath = resolve(cwd, options.out ?? DEFAULT_MANIFEST_PATH);
  await writeManifest(outPath, result.manifest);

  let baselinePath: string | undefined;
  if (options.updateBaseline) {
    baselinePath = await writeBaseline(
      cwd,
      result.diagnostics,
      config.baseline ?? DEFAULT_BASELINE_PATH,
    );
  }

  return { result, outPath, baselinePath };
}
