import pkg from '../package.json' with { type: 'json' };
import { defineConfig, findConfigFile, loadConfig } from './config.js';

export { defineConfig, findConfigFile, loadConfig };
export { initConfig, type InitOptions, type InitResult } from './cli/init.js';
export {
  scanProject,
  writeManifest,
  type ScanProjectOptions,
  type ScanResult,
  type ScanStats,
} from './scanner/index.js';
export * from './schema/index.js';

export const VERSION: string = pkg.version;
