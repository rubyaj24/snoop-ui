import { resolve } from 'node:path';
import { loadConfig } from '@snoopui/core/config.js';
import {
  loadBaseline,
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
  /** Findings not in the baseline. */
  newFindings: number;
  /** Findings hidden because the baseline lists them. */
  knownFindings: number;
  /** Why the baseline file was not used, when it could not be. */
  baselineProblem?: string;
}

export const DEFAULT_MANIFEST_PATH = '.snoop/manifest.json';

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

  const all = result.diagnostics.diagnostics;
  if (options.updateBaseline) {
    const baselinePath = await writeBaseline(cwd, result.diagnostics, config.baseline);
    return { result, outPath, baselinePath, newFindings: 0, knownFindings: all.length };
  }

  const { baseline, problem } = await loadBaseline(cwd, config.baseline);
  const known = new Set(baseline.fingerprints);
  const knownFindings = all.filter((d) => known.has(d.fingerprint)).length;
  return {
    result,
    outPath,
    newFindings: all.length - knownFindings,
    knownFindings,
    ...(problem ? { baselineProblem: problem } : {}),
  };
}
