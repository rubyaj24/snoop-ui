import pkg from '../package.json' with { type: 'json' };
import { defineConfig, findConfigFile, loadConfig } from './config.js';

export { defineConfig, findConfigFile, loadConfig };
export * from './schema/index.js';

export const VERSION: string = pkg.version;
