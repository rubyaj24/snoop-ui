export { analyzeFile, type AnalyzeFileOptions, type AnalyzeFileResult } from './analyze.js';
export {
  createImportResolver,
  type ImportResolver,
  type ImportResolverOptions,
} from './resolve.js';
export {
  scanProject,
  writeManifest,
  type ScanProjectOptions,
  type ScanResult,
  type ScanStats,
} from './scan.js';
export {
  diffManifests,
  diffDiagnostics,
  formatDiffMarkdown,
  type DiffResult,
} from '../scan/diff.js';
export {
  loadBaseline,
  resolveBaselinePath,
  writeBaseline,
  type LoadedBaseline,
} from './baseline.js';
export * from './types.js';
