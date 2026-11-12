import pkg from '../package.json' with { type: 'json' };
import { defineConfig, findConfigFile, loadConfig } from './config.js';

export { defineConfig, findConfigFile, loadConfig };
export {
  scanProject,
  writeManifest,
  type ScanProjectOptions,
  type ScanResult,
  type ScanStats,
} from './scanner/index.js';
export * from './schema/index.js';
export * from './styles/index.js';
export * from './rules/index.js';
export * from './runtime/protocol.js';

export const VERSION: string = pkg.version;
